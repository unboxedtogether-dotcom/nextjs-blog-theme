import { approvedBytes, PAID_GUIDE, query, readyForCheckout, transaction } from './education.mjs';
import { prepareGuideSandboxPrice, stripeClient } from './education-payment.mjs';
import { ensurePortalConfiguration, prepareTierSandboxPrice, TIER_ONE } from './membership-payment.mjs';

// In a non-production deploy with a Stripe sandbox key, the Complete Guide and
// Tier 1 are published automatically against their sandbox prices so the full
// customer journey can be tested without first visiting the team area. It
// never runs in production, only writes to this deploy's own database branch,
// and reuses the fixed sandbox products, so it cannot create duplicates.
let pending = null;

async function publishGuide(stripe) {
  const [guide] = await query(`SELECT p.status,p.title,price.id AS price_id,price.amount,price.currency,price.stripe_product,price.stripe_price
    FROM education_products p JOIN education_prices price ON price.product=p.slug AND price.active AND NOT price.livemode WHERE p.slug=$1`, [PAID_GUIDE]);
  if (guide?.stripe_product === 'prod_unboxed_barcode_complete_guide') await prepareGuideSandboxPrice(stripe, guide.title);
  if (!guide || guide.status !== 'draft' || guide.amount !== 499 || guide.currency !== 'gbp') return;
  const [version] = await query('SELECT * FROM education_versions WHERE product=$1 AND published_at<=now() ORDER BY published_at DESC LIMIT 1', [PAID_GUIDE]);
  if (!version || !await approvedBytes(version)) return;
  const ids = guide.stripe_price ? null : await prepareGuideSandboxPrice(stripe, guide.title);
  await transaction(async (execute) => {
    if (ids) await execute('UPDATE education_prices SET stripe_product=$2,stripe_price=$3 WHERE id=$1 AND stripe_price IS NULL', [guide.price_id, ids.stripe_product, ids.stripe_price]);
    await execute(`UPDATE education_products SET status='published' WHERE slug=$1 AND status='draft'`, [PAID_GUIDE]);
    await execute(`INSERT INTO education_audit(actor,action,resource) VALUES('system','sandbox_auto_published',$1)`, [PAID_GUIDE]);
  });
}

async function publishTier(stripe) {
  const [plan] = await query(`SELECT mp.status,mp.name,price.id AS price_id,price.amount,price.currency,price.billing_interval,price.stripe_product,price.stripe_price
    FROM membership_plans mp JOIN membership_plan_prices price ON price.plan=mp.slug AND price.active AND NOT price.livemode WHERE mp.slug=$1`, [TIER_ONE]);
  if (plan?.stripe_product === 'prod_unboxed_tier_1_membership') await prepareTierSandboxPrice(stripe, plan.name);
  if (!plan || plan.status !== 'draft' || plan.amount !== 499 || plan.currency !== 'gbp' || plan.billing_interval !== 'month') return;
  const ids = plan.stripe_price ? null : await prepareTierSandboxPrice(stripe, plan.name);
  await transaction(async (execute) => {
    if (ids) await execute('UPDATE membership_plan_prices SET stripe_product=$2,stripe_price=$3 WHERE id=$1 AND stripe_price IS NULL', [plan.price_id, ids.stripe_product, ids.stripe_price]);
    await execute(`UPDATE membership_plans SET status='published',updated_at=now() WHERE slug=$1 AND status='draft'`, [TIER_ONE]);
    await execute(`INSERT INTO education_audit(actor,action,resource) VALUES('system','sandbox_auto_published',$1)`, [TIER_ONE]);
  });
}

const errorCode = (error) => (/^[a-z_]{2,40}$/.test(error?.code || '') ? error.code : error?.name || 'SERVICE_ERROR');

// Each step runs on its own, so a problem with one item never blocks the others.
export function ensureSandboxCatalogue(deployment) {
  if (!readyForCheckout(deployment)) return Promise.resolve();
  if (!pending) {
    const stripe = stripeClient();
    pending = Promise.all([
      ['guide', () => publishGuide(stripe)], ['tier-1', () => publishTier(stripe)], ['portal', () => ensurePortalConfiguration(stripe, false)],
    ].map(([step, run]) => run().then(() => true, (error) => {
      console.error(`Sandbox catalogue step ${step} failed`, errorCode(error));
      return false;
    }))).then((results) => { if (results.includes(false)) pending = null; });
  }
  return pending;
}
