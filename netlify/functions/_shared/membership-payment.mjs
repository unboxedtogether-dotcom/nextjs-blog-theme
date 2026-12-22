import { audit, canCheckout, liveCheckoutEnabled, query, subscriptionAccessStates, transaction, uuid } from './education.mjs';

// Subscription states that keep a member's included content unlocked, and
// the states in which a member must not be offered a second subscription.
export const accessStates = ['active', 'trialing', 'past_due'];
const blockingStates = [...accessStates, 'incomplete', 'unpaid', 'paused'];
const stripeStates = new Set(['incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'unpaid', 'canceled', 'paused']);
const seconds = (value) => (value ? new Date(value * 1000).toISOString() : null);
const idOf = (value) => (typeof value === 'string' ? value : value?.id || null);

export const TIER_ONE = 'tier-1';
export const membershipEvents = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed', 'invoice.paid', 'invoice.payment_failed'];

export const planProjection = `mp.slug,mp.tier_id,t.name AS tier_name,mp.name,mp.summary,mp.description,mp.terms,mp.status,mp.position,
  price.id AS price_id,price.amount,price.currency,price.billing_interval,price.stripe_product,price.stripe_price,
  coalesce((SELECT jsonb_agg(jsonb_build_object('slug',p.slug,'title',p.title) ORDER BY p.title) FROM education_membership_benefits b
    JOIN education_products p ON p.slug=b.product WHERE b.tier_id=mp.tier_id),'[]'::jsonb) AS includes`;
export const planJoins = `JOIN membership_tiers t ON t.id=mp.tier_id
  LEFT JOIN membership_plan_prices price ON price.plan=mp.slug AND price.active AND price.livemode=$1`;

export async function verifyRecurringPrice(stripe, product, item, amount, currency, interval, live) {
  const price = await stripe.prices.retrieve(item, { expand: ['product'] });
  if (!price.active || price.type !== 'recurring' || price.recurring?.interval !== interval || price.recurring?.interval_count !== 1
    || price.recurring?.usage_type !== 'licensed' || price.unit_amount !== amount || price.currency !== currency
    || idOf(price.product) !== product || price.product?.active === false || price.livemode !== live) {
    throw new Error('Stripe price does not match the approved recurring membership price.');
  }
  return price;
}

// Creates or reuses the sandbox Tier 1 product and its £4.99 monthly price.
// The fixed product ID and idempotency key mean pressing the button again
// never creates a duplicate product.
// Digital Books - viewable only - subscription - with conditional rights.
export const TIER_TAX_CODE = 'txcd_10302003';

export async function prepareTierSandboxPrice(stripe, name) {
  const productId = 'prod_unboxed_tier_1_membership';
  let product;
  try {
    product = await stripe.products.retrieve(productId);
  } catch (error) {
    if (error.code !== 'resource_missing') throw error;
    product = await stripe.products.create({ id: productId, name, tax_code: TIER_TAX_CODE, metadata: { unboxed_catalogue: 'membership-tier-1' },
      default_price_data: { unit_amount: 499, currency: 'gbp', recurring: { interval: 'month' } } },
    { idempotencyKey: 'unboxed-tier-1-membership-gbp-499-month-v1' });
  }
  if (!product.tax_code) product = await stripe.products.update(productId, { tax_code: TIER_TAX_CODE });
  const priceId = idOf(product.default_price);
  if (product.livemode !== false || !priceId) throw new Error('The sandbox membership product has no usable default price.');
  await verifyRecurringPrice(stripe, productId, priceId, 499, 'gbp', 'month', false);
  return { stripe_product: productId, stripe_price: priceId };
}

// The billing portal uses a configuration this site owns, so customers can
// update cards, see invoices and cancel at period end, but cannot switch to
// prices the site does not know about.
let portalConfiguration = {};
export async function ensurePortalConfiguration(stripe, live) {
  if (portalConfiguration[live]) return portalConfiguration[live];
  const existing = (await stripe.billingPortal.configurations.list({ active: true, limit: 100 })).data
    .find((item) => item.metadata?.unboxed === 'member-portal-v1' && item.livemode === live);
  const configuration = existing || await stripe.billingPortal.configurations.create({
    business_profile: { headline: 'Manage your Unboxed Together membership' },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ['email', 'address', 'name'] },
      subscription_cancel: { enabled: true, mode: 'at_period_end', proration_behavior: 'none' },
    },
    metadata: { unboxed: 'member-portal-v1' },
  }, { idempotencyKey: `unboxed-member-portal-v1-${live ? 'live' : 'test'}` });
  portalConfiguration[live] = configuration.id;
  return configuration.id;
}

async function customerFor(stripe, user, live) {
  const [stored] = await query('SELECT stripe_customer FROM membership_stripe_customers WHERE user_id=$1 AND livemode=$2', [user.id, live]);
  if (stored) return stored.stripe_customer;
  const customer = await stripe.customers.create({ email: user.email || undefined, metadata: { unboxed_user: user.id } },
    { idempotencyKey: `unboxed-customer-${live ? 'live' : 'test'}-${user.id}` });
  if (customer.livemode !== live) throw new Error('Stripe customer environment mismatch.');
  await query('INSERT INTO membership_stripe_customers(user_id,livemode,stripe_customer) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [user.id, live, customer.id]);
  const [saved] = await query('SELECT stripe_customer FROM membership_stripe_customers WHERE user_id=$1 AND livemode=$2', [user.id, live]);
  return saved.stripe_customer;
}

export async function subscribe(stripe, user, slug, origin, context) {
  if (!canCheckout(context)) return { error: 'Membership checkout is not enabled.', status: 503 };
  const live = liveCheckoutEnabled(context);
  const row = await transaction(async (execute) => {
    await execute('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`membership:${user.id}`]);
    const [current] = await execute(`SELECT id FROM membership_subscriptions WHERE user_id=$1 AND livemode=$2 AND status=ANY($3::text[]) LIMIT 1`, [user.id, live, blockingStates]);
    if (current) return { member: true };
    const [plan] = await execute(`SELECT mp.slug,price.id AS price_id,price.amount,price.currency,price.billing_interval,price.stripe_product,price.stripe_price
      FROM membership_plans mp JOIN membership_plan_prices price ON price.plan=mp.slug AND price.active AND price.livemode=$2
      WHERE mp.slug=$1 AND mp.status='published' AND price.stripe_price IS NOT NULL AND price.stripe_product IS NOT NULL`, [slug, live]);
    if (!plan) return null;
    const [pending] = await execute(`SELECT * FROM membership_subscriptions WHERE user_id=$1 AND plan=$2 AND livemode=$3 AND status='pending' AND price_id=$4
      AND created_at > now()-interval '23 hours' ORDER BY created_at DESC LIMIT 1`, [user.id, slug, live, plan.price_id]);
    if (pending) return { ...plan, ...pending };
    const [created] = await execute('INSERT INTO membership_subscriptions(user_id,plan,price_id,livemode) VALUES($1,$2,$3,$4) RETURNING *', [user.id, slug, plan.price_id, live]);
    return { ...plan, ...created };
  });
  if (!row) return { error: 'This membership is not available.', status: 404 };
  if (row.member) return { member: true };
  if (row.checkout_session) {
    const existing = await stripe.checkout.sessions.retrieve(row.checkout_session);
    if (existing.status === 'open' && existing.url) return { url: existing.url, subscription: row.id };
    if (existing.status === 'complete') return { pending: true, subscription: row.id };
    await query(`UPDATE membership_subscriptions SET status='expired',updated_at=now() WHERE id=$1 AND status='pending'`, [row.id]);
    return { error: 'The previous checkout expired. Select Join again to start a new one.', status: 409 };
  }
  await verifyRecurringPrice(stripe, row.stripe_product, row.stripe_price, row.amount, row.currency, row.billing_interval, live);
  const customer = await customerFor(stripe, user, live);
  const metadata = { membership_subscription: row.id, unboxed_user: user.id };
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription', customer, client_reference_id: row.id, metadata,
    line_items: [{ price: row.stripe_price, quantity: 1 }],
    subscription_data: { metadata },
    success_url: `${origin}/members/profile?subscription=processing#membership`,
    cancel_url: `${origin}/membership?subscription=cancelled`,
  }, { idempotencyKey: `membership-${row.id}-v2` }).catch(async (error) => {
    if (error?.type === 'StripeInvalidRequestError') await query(`UPDATE membership_subscriptions SET status='expired',updated_at=now() WHERE id=$1 AND status='pending' AND checkout_session IS NULL`, [row.id]);
    throw error;
  });
  await query('UPDATE membership_subscriptions SET checkout_session=$2,stripe_customer=$3,updated_at=now() WHERE id=$1 AND checkout_session IS NULL', [row.id, session.id, customer]);
  return session.url ? { url: session.url, subscription: row.id } : { pending: true, subscription: row.id };
}

// Reads the subscription from Stripe and stores its current state. Running it
// again, or out of order, always converges on what Stripe reports.
export async function syncSubscription(stripe, live, subscriptionId, { actor = null, localId = null } = {}) {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (subscription.livemode !== live) return false;
  const reference = localId || subscription.metadata?.membership_subscription;
  return transaction(async (execute) => {
    const [row] = await execute(`SELECT * FROM membership_subscriptions WHERE stripe_subscription=$1 OR ($2::uuid IS NOT NULL AND id=$2::uuid)
      ORDER BY (stripe_subscription=$1) DESC NULLS LAST LIMIT 1 FOR UPDATE`, [subscription.id, uuid(reference) ? reference : null]);
    if (!row || row.livemode !== live) return false;
    if ((subscription.metadata?.unboxed_user && subscription.metadata.unboxed_user !== row.user_id)
      || (row.stripe_subscription && row.stripe_subscription !== subscription.id)
      || (row.stripe_customer && row.stripe_customer !== idOf(subscription.customer))) throw new Error('Subscription verification failed');
    const items = subscription.items?.data || [];
    const [price] = items.length === 1 && items[0].quantity === 1
      ? await execute('SELECT id FROM membership_plan_prices WHERE plan=$1 AND livemode=$2 AND stripe_price=$3 ORDER BY active DESC,created_at DESC LIMIT 1', [row.plan, live, items[0].price?.id])
      : [];
    if (!price) throw new Error('Subscription price verification failed');
    const status = stripeStates.has(subscription.status) ? subscription.status : 'incomplete';
    const periodEnd = items[0].current_period_end || subscription.current_period_end;
    await execute(`UPDATE membership_subscriptions SET status=$2,stripe_subscription=$3,stripe_customer=$4,price_id=$5,cancel_at_period_end=$6,
      current_period_end=$7,started_at=coalesce(started_at,$8),canceled_at=$9,ended_at=$10,updated_at=now() WHERE id=$1`,
    [row.id, status, subscription.id, idOf(subscription.customer), price.id, Boolean(subscription.cancel_at_period_end || subscription.cancel_at),
      seconds(periodEnd), seconds(subscription.start_date), seconds(subscription.canceled_at), seconds(subscription.ended_at)]);
    if (accessStates.includes(status)) {
      await execute(`INSERT INTO education_licences(user_id,product) SELECT s.user_id,b.product FROM membership_subscriptions s
        JOIN membership_plans mp ON mp.slug=s.plan JOIN education_membership_benefits b ON b.tier_id=mp.tier_id JOIN profiles p ON p.id=s.user_id
        WHERE s.id=$1 AND s.status IN (${subscriptionAccessStates}) ON CONFLICT DO NOTHING`, [row.id]);
    }
    if (actor || status !== row.status || Boolean(subscription.cancel_at_period_end) !== row.cancel_at_period_end) {
      await audit(execute, actor, 'subscription_synced', row.id, { status, cancel_at_period_end: Boolean(subscription.cancel_at_period_end) });
    }
    return { id: row.id, status };
  });
}

export async function completeSubscriptionCheckout(stripe, live, session) {
  const localId = session.metadata?.membership_subscription;
  if (!uuid(localId) || session.client_reference_id !== localId || session.mode !== 'subscription' || session.livemode !== live) return false;
  if (session.status === 'expired') {
    await query(`UPDATE membership_subscriptions SET status='expired',updated_at=now() WHERE id=$1 AND status='pending' AND livemode=$2`, [localId, live]);
    return true;
  }
  const subscription = idOf(session.subscription);
  if (!subscription) return false;
  await query('UPDATE membership_subscriptions SET checkout_session=coalesce(checkout_session,$2),updated_at=now() WHERE id=$1 AND livemode=$3', [localId, session.id, live]);
  return syncSubscription(stripe, live, subscription, { localId });
}

async function refundedAmount(stripe, intentId) {
  if (!intentId) return 0;
  const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
  return intent.latest_charge?.amount_refunded || 0;
}

export async function recordInvoice(stripe, live, invoiceId, actor = null) {
  const invoice = await stripe.invoices.retrieve(invoiceId, { expand: ['payments'] });
  if (invoice.livemode !== live) return false;
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription) || idOf(invoice.subscription);
  if (!subscriptionId) return false;
  const synced = await syncSubscription(stripe, live, subscriptionId, { actor });
  if (!synced) return false;
  const intent = idOf(invoice.payments?.data?.find((item) => item.payment?.type === 'payment_intent')?.payment?.payment_intent) || idOf(invoice.payment_intent);
  const refunded = await refundedAmount(stripe, intent);
  const period = invoice.lines?.data?.[0]?.period || {};
  await query(`INSERT INTO membership_invoices(id,subscription_id,user_id,livemode,number,status,amount_paid,amount_refunded,currency,payment_intent,hosted_invoice_url,period_start,period_end,paid_at)
    SELECT $1,s.id,s.user_id,s.livemode,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM membership_subscriptions s WHERE s.id=$2
    ON CONFLICT(id) DO UPDATE SET number=EXCLUDED.number,status=EXCLUDED.status,amount_paid=EXCLUDED.amount_paid,amount_refunded=EXCLUDED.amount_refunded,
      payment_intent=coalesce(EXCLUDED.payment_intent,membership_invoices.payment_intent),hosted_invoice_url=EXCLUDED.hosted_invoice_url,
      period_start=EXCLUDED.period_start,period_end=EXCLUDED.period_end,paid_at=coalesce(EXCLUDED.paid_at,membership_invoices.paid_at),updated_at=now()`,
  [invoice.id, synced.id, invoice.number || null, invoice.status || 'open', invoice.amount_paid || 0, refunded, invoice.currency, intent,
    invoice.hosted_invoice_url || null, seconds(period.start || invoice.period_start), seconds(period.end || invoice.period_end), seconds(invoice.status_transitions?.paid_at)]);
  return true;
}

// Refund and dispute events carry a payment intent. Membership invoices are
// found through Stripe's invoice payments, not through checkout metadata.
export async function recordMembershipCharge(stripe, live, intentId) {
  const [known] = await query('SELECT id FROM membership_invoices WHERE payment_intent=$1 AND livemode=$2', [intentId, live]);
  let invoiceId = known?.id;
  if (!invoiceId) {
    const payments = await stripe.invoicePayments.list({ payment: { type: 'payment_intent', payment_intent: intentId }, limit: 1 });
    invoiceId = idOf(payments.data[0]?.invoice);
  }
  return invoiceId ? recordInvoice(stripe, live, invoiceId) : false;
}

export async function memberSubscription(userId, live) {
  const [subscription] = await query(`SELECT s.id,s.plan,s.status,s.cancel_at_period_end,s.current_period_end,s.started_at,s.canceled_at,s.ended_at,s.created_at,
      mp.name,price.amount,price.currency,price.billing_interval,(s.stripe_customer IS NOT NULL) AS has_billing
    FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug=s.plan JOIN membership_plan_prices price ON price.id=s.price_id
    WHERE s.user_id=$1 AND s.livemode=$2 AND s.status<>'expired' ORDER BY (s.status=ANY($3::text[])) DESC,s.created_at DESC LIMIT 1`, [userId, live, blockingStates]);
  return subscription || null;
}

export async function setCancelAtPeriodEnd(stripe, live, userId, cancel, actor) {
  const [row] = await query(`SELECT id,stripe_subscription FROM membership_subscriptions WHERE user_id=$1 AND livemode=$2 AND stripe_subscription IS NOT NULL
    AND status=ANY($3::text[]) ORDER BY created_at DESC LIMIT 1`, [userId, live, accessStates]);
  if (!row) return false;
  await stripe.subscriptions.update(row.stripe_subscription, { cancel_at_period_end: cancel });
  return syncSubscription(stripe, live, row.stripe_subscription, { actor });
}

export async function portalSession(stripe, live, userId, origin) {
  const [customer] = await query('SELECT stripe_customer FROM membership_stripe_customers WHERE user_id=$1 AND livemode=$2', [userId, live]);
  if (!customer) return null;
  const configuration = await ensurePortalConfiguration(stripe, live);
  const session = await stripe.billingPortal.sessions.create({ customer: customer.stripe_customer, configuration, return_url: `${origin}/members/profile#membership` });
  return session.url;
}

export async function adminCancel(stripe, live, id, immediately, actor) {
  const [row] = await query('SELECT stripe_subscription FROM membership_subscriptions WHERE id=$1 AND livemode=$2 AND stripe_subscription IS NOT NULL', [id, live]);
  if (!row) return false;
  if (immediately) await stripe.subscriptions.cancel(row.stripe_subscription, {}, { idempotencyKey: `membership-cancel-${id}` });
  else await stripe.subscriptions.update(row.stripe_subscription, { cancel_at_period_end: true });
  return syncSubscription(stripe, live, row.stripe_subscription, { actor });
}

export async function adminRefundInvoice(stripe, live, invoiceId, actor) {
  const [invoice] = await query('SELECT id,payment_intent,amount_paid,amount_refunded FROM membership_invoices WHERE id=$1 AND livemode=$2', [invoiceId, live]);
  if (!invoice?.payment_intent || invoice.amount_paid <= invoice.amount_refunded) return false;
  await stripe.refunds.create({ payment_intent: invoice.payment_intent, metadata: { membership_invoice: invoice.id } }, { idempotencyKey: `membership-refund-${invoice.id}` });
  await recordInvoice(stripe, live, invoice.id, actor);
  await audit(query, actor, 'membership_invoice_refunded', invoice.id);
  return true;
}
