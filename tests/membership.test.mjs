import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TestDatabase, verifyEmail } from './support/database.mjs';

const origin = 'https://membership.test';
const member = { sub: randomUUID(), email: 'member@membership.test', app_metadata: { roles: ['member'] } };
const admin = { sub: randomUUID(), email: 'admin@membership.test', app_metadata: { roles: ['member', 'admin'] } };
let database;
let store;
let membership;
let adminEducation;
let payments;

function call(handler, user, path, body, context) {
  globalThis.netlifyIdentityContext = user ? { user } : undefined;
  return handler(new Request(`${origin}${path}`, { headers: { origin }, ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) }), context);
}

before(async () => {
  delete process.env.RESEND_API_KEY;
  database = new TestDatabase();
  const url = await database.start();
  await database.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations', import.meta.url)));
  process.env.NETLIFY_DB_URL = url;
  delete process.env.NETLIFY_DATABASE_URL;
  store = await import('../netlify/functions/_shared/education.mjs');
  membership = (await import('../netlify/functions/membership.mjs')).default;
  adminEducation = (await import('../netlify/functions/admin-education.mjs')).default;
  payments = await import('../netlify/functions/_shared/membership-payment.mjs');
  await store.query('INSERT INTO profiles(id,display_name,account_email) VALUES($1,$2,$3)', [member.sub, 'Member', member.email]);
  await store.query('INSERT INTO member_admins(email,added_by) VALUES($1,$2)', [admin.email, 'test']);
  await verifyEmail(store, admin);
});

after(async () => { delete globalThis.netlifyIdentityContext; await database?.stop(); });

const production = { deploy: { context: 'production' } };
const preview = { deploy: { context: 'deploy-preview' } };

test('Tier 1 starts as an unpublished £4.99 monthly draft that includes the Complete Guide', async () => {
  const [plan] = await store.query(`SELECT mp.status,mp.tier_id,price.amount,price.currency,price.billing_interval,price.livemode FROM membership_plans mp JOIN membership_plan_prices price ON price.plan=mp.slug AND price.active WHERE mp.slug='tier-1'`);
  assert.deepEqual(plan, { status: 'draft', tier_id: 'tier-1', amount: 499, currency: 'gbp', billing_interval: 'month', livemode: false });
  const [benefit] = await store.query(`SELECT product FROM education_membership_benefits WHERE tier_id='tier-1'`);
  assert.equal(benefit.product, store.PAID_GUIDE);
  const response = await call(membership, null, '/api/membership/plans', undefined, production);
  assert.deepEqual((await response.json()).plans, []);
});

test('production refuses membership checkout and plan publication without approval', async () => {
  assert.equal((await call(membership, member, '/api/membership/subscribe', { plan: 'tier-1', accept: true }, production)).status, 503);
  const response = await call(adminEducation, admin, '/api/admin/education/plan', { slug: 'tier-1', tier_id: 'tier-1', name: 'Tier 1', terms: 'Terms', status: 'published', amount: 499, currency: 'gbp', billing_interval: 'month', stripe_product: 'prod_x', stripe_price: 'price_x' }, production);
  assert.equal(response.status, 409);
  assert.equal((await call(adminEducation, admin, '/api/admin/education/prepare-sandbox', {}, production)).status, 409);
  assert.equal((await call(adminEducation, member, '/api/admin/education/prepare-sandbox', {}, preview)).status, 403);
  const [plan] = await store.query(`SELECT status FROM membership_plans WHERE slug='tier-1'`);
  assert.equal(plan.status, 'draft');
});

test('sandbox Tier 1 price is created once and must be a £4.99 monthly price', async () => {
  let product;
  let creations = 0;
  let interval = 'month';
  const stripe = {
    products: {
      retrieve: async () => { if (!product) throw Object.assign(new Error('Not found'), { code: 'resource_missing' }); return product; },
      create: async (input, options) => {
        creations += 1;
        assert.deepEqual(input.default_price_data, { unit_amount: 499, currency: 'gbp', recurring: { interval: 'month' } });
        assert.ok(options.idempotencyKey);
        assert.equal(input.tax_code, 'txcd_10302003');
        product = { id: input.id, default_price: 'price_test_tier', active: true, livemode: false, tax_code: input.tax_code };
        return product;
      },
    },
    prices: { retrieve: async () => ({ id: 'price_test_tier', active: true, type: 'recurring', recurring: { interval, interval_count: 1, usage_type: 'licensed' }, unit_amount: 499, currency: 'gbp', product, livemode: false }) },
  };
  const first = await payments.prepareTierSandboxPrice(stripe, 'Tier 1 Membership');
  assert.deepEqual(await payments.prepareTierSandboxPrice(stripe, 'Tier 1 Membership'), first);
  assert.equal(creations, 1);
  interval = 'year';
  await assert.rejects(payments.prepareTierSandboxPrice(stripe, 'Tier 1 Membership'), /does not match/);
});

test('an active subscription unlocks included content and cancellation withdraws it', async () => {
  const [price] = await store.query(`UPDATE membership_plan_prices SET stripe_product='prod_tier',stripe_price='price_tier' WHERE plan='tier-1' AND active AND NOT livemode RETURNING id`);
  const [row] = await store.query(`INSERT INTO membership_subscriptions(user_id,plan,price_id,livemode,stripe_customer) VALUES($1,'tier-1',$2,false,'cus_test') RETURNING id`, [member.sub, price.id]);
  const subscription = { id: 'sub_test', livemode: false, status: 'active', customer: 'cus_test', cancel_at_period_end: false, start_date: 1700000000, canceled_at: null, ended_at: null,
    metadata: { membership_subscription: row.id, unboxed_user: member.sub }, items: { data: [{ quantity: 1, price: { id: 'price_tier' }, current_period_end: 1900000000 }] } };
  const stripe = { subscriptions: { retrieve: async () => structuredClone(subscription) } };
  const access = async () => (await store.query(`${store.eligible} SELECT DISTINCT product,source FROM eligible_versions`, [member.sub])).filter((item) => item.product === store.PAID_GUIDE);
  assert.deepEqual(await access(), []);
  assert.deepEqual(await payments.syncSubscription(stripe, false, 'sub_test'), { id: row.id, status: 'active' });
  // A membership benefit never unlocks a publication that is still a draft.
  const [{ status: previous }] = await store.query('SELECT status FROM education_products WHERE slug=$1', [store.PAID_GUIDE]);
  await store.query(`UPDATE education_products SET status='draft' WHERE slug=$1`, [store.PAID_GUIDE]);
  assert.deepEqual(await access(), []);
  await store.query(`UPDATE education_products SET status='published' WHERE slug=$1`, [store.PAID_GUIDE]);
  assert.deepEqual(await access(), [{ product: store.PAID_GUIDE, source: 'membership' }]);
  // A live-mode event can never update a sandbox record.
  assert.equal(await payments.syncSubscription(stripe, true, 'sub_test'), false);
  // A subscription for another member is rejected.
  await assert.rejects(payments.syncSubscription({ subscriptions: { retrieve: async () => ({ ...structuredClone(subscription), metadata: { membership_subscription: row.id, unboxed_user: 'someone-else' } }) } }, false, 'sub_test'), /verification/);
  subscription.cancel_at_period_end = true;
  await payments.syncSubscription(stripe, false, 'sub_test');
  assert.equal((await access()).length, 1);
  subscription.status = 'canceled';
  subscription.ended_at = 1800000000;
  await payments.syncSubscription(stripe, false, 'sub_test');
  assert.deepEqual(await access(), []);
  const status = await (await call(membership, member, '/api/membership/status', undefined, preview)).json();
  assert.equal(status.subscription.status, 'canceled');
  assert.deepEqual(status.included, []);
  await store.query('UPDATE education_products SET status=$2 WHERE slug=$1', [store.PAID_GUIDE, previous]);
});

test('invoices are recorded once with their refunds', async () => {
  const [row] = await store.query(`SELECT id FROM membership_subscriptions WHERE stripe_subscription='sub_test'`);
  const stripe = {
    subscriptions: { retrieve: async () => ({ id: 'sub_test', livemode: false, status: 'active', customer: 'cus_test', start_date: 1700000000, metadata: { membership_subscription: row.id, unboxed_user: member.sub }, items: { data: [{ quantity: 1, price: { id: 'price_tier' }, current_period_end: 1900000000 }] } }) },
    invoices: { retrieve: async () => ({ id: 'in_test', livemode: false, number: 'UT-0001', status: 'paid', amount_paid: 499, currency: 'gbp', parent: { subscription_details: { subscription: 'sub_test' } }, payments: { data: [{ payment: { type: 'payment_intent', payment_intent: 'pi_test' } }] }, status_transitions: { paid_at: 1700000100 }, lines: { data: [{ period: { start: 1700000000, end: 1702600000 } }] } }) },
    paymentIntents: { retrieve: async () => ({ latest_charge: { amount_refunded: refunded } }) },
    invoicePayments: { list: async () => ({ data: [{ invoice: 'in_test' }] }) },
  };
  let refunded = 0;
  assert.equal(await payments.recordInvoice(stripe, false, 'in_test'), true);
  assert.equal(await payments.recordInvoice(stripe, false, 'in_test'), true);
  refunded = 499;
  assert.equal(await payments.recordMembershipCharge(stripe, false, 'pi_test'), true);
  const invoices = await store.query('SELECT id,amount_paid,amount_refunded FROM membership_invoices');
  assert.deepEqual(invoices, [{ id: 'in_test', amount_paid: 499, amount_refunded: 499 }]);
});
