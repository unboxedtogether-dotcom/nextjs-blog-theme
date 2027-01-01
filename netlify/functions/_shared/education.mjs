import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { createHash } from 'node:crypto';
import { privateHeaders } from './access.mjs';

const db = getDatabase();
export const query = async (sql, params = []) => (await db.pool.query(sql, params)).rows;
export async function transaction(work) {
  const connection = await db.pool.connect();
  try {
    await connection.query('BEGIN');
    const result = await work(async (sql, params = []) => (await connection.query(sql, params)).rows);
    await connection.query('COMMIT');
    return result;
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export const FREE_GUIDE = 'barcode-free-information-guide';
export const PAID_GUIDE = '30-day-barcode-challenge-complete-guide';
export { privateHeaders };
export const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
export const isSameOrigin = (request) => request.headers.get('origin') === new URL(request.url).origin;
export const publications = () => getStore({ name: 'education-publications', consistency: 'strong' });
export async function approvedBytes(version) {
  const source = await publications().get(version.asset_key, { type: 'arrayBuffer' });
  if (!source) return null;
  if (version.sha256 && createHash('sha256').update(Buffer.from(source)).digest('hex') !== version.sha256) return null;
  return source;
}
export const safeSlug = (value) => typeof value === 'string' && value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
export const uuid = (value) => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export const publicProduct = `(p.status='published' OR (p.status='scheduled' AND p.releases_at <= now()))`;
export const deployContext = (context) => context?.deploy?.context || process.env.CONTEXT;
export const readyForCheckout = (context) => ['deploy-preview','branch-deploy','dev'].includes(context) && (process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_') && Boolean(process.env.STRIPE_WEBHOOK_SECRET);
export const liveCheckoutEnabled = (context) => context === 'production' && process.env.EDUCATION_LIVE_CHECKOUT === 'approved' && (process.env.STRIPE_SECRET_KEY || '').startsWith('sk_live_') && Boolean(process.env.STRIPE_WEBHOOK_SECRET);
// Admin-only checklist explaining why live checkout is on or off. It reports
// what kind of credential is stored (by prefix), never any part of its value.
const keyKinds = [['sk_live_','live secret key'],['sk_test_','sandbox secret key'],['rk_live_','live restricted key'],['rk_test_','sandbox restricted key'],['pk_live_','live publishable key'],['pk_test_','sandbox publishable key'],['whsec_','webhook signing secret']];
export const credentialKind = (value) => !value ? 'not set' : keyKinds.find(([prefix]) => value.startsWith(prefix))?.[1] || 'unrecognised value';
export const liveCheckoutStatus = (context) => {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhook = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const approval = process.env.EDUCATION_LIVE_CHECKOUT || '';
  return [
    { check: 'Running as the production site', ok: context === 'production', found: context || 'unknown' },
    { check: 'EDUCATION_LIVE_CHECKOUT is "approved"', ok: approval === 'approved', found: approval ? (approval === 'approved' ? 'approved' : 'a different value') : 'not set' },
    { check: 'STRIPE_SECRET_KEY is a live secret key (sk_live_…)', ok: key.startsWith('sk_live_') && key === process.env.STRIPE_SECRET_KEY, found: key !== (process.env.STRIPE_SECRET_KEY || '') ? 'value has extra spaces' : credentialKind(key) },
    { check: 'STRIPE_WEBHOOK_SECRET is a signing secret (whsec_…)', ok: webhook.startsWith('whsec_') && webhook === process.env.STRIPE_WEBHOOK_SECRET, found: webhook !== (process.env.STRIPE_WEBHOOK_SECRET || '') ? 'value has extra spaces' : credentialKind(webhook) },
  ];
};
export const canCheckout = (context) => readyForCheckout(context) || liveCheckoutEnabled(context);

export async function grant(execute, { userId, product, source, sourceRef, version, updates = false, actor = null, reason = null, expires = null }) {
  await execute('INSERT INTO education_licences (user_id, product) VALUES ($1,$2) ON CONFLICT DO NOTHING', [userId, product]);
  return execute(`INSERT INTO education_entitlements (user_id,product,source,source_ref,version_id,includes_updates,granted_by,reason,expires_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (user_id,product,source,source_ref) DO NOTHING RETURNING id`,
  [userId, product, source, sourceRef, version, updates, actor, reason, expires]);
}

export async function addFreeChallengeGuide(userId) {
  await transaction(async (execute) => {
    const [version] = await execute('SELECT id FROM education_versions WHERE product=$1 AND published_at <= now() ORDER BY published_at LIMIT 1', [FREE_GUIDE]);
    if (version) await grant(execute, { userId, product: FREE_GUIDE, source: 'free', sourceRef: 'challenge-guide', version: version.id, updates: true });
  });
}

export async function syncBenefits(userId, execute = query) {
  await execute(`INSERT INTO education_licences(user_id,product)
    SELECT p.id,b.product FROM profiles p JOIN education_membership_benefits b ON b.tier_id=p.membership_tier
    WHERE p.id=$1 AND p.membership_status='active' ON CONFLICT DO NOTHING`, [userId]);
  await execute(`INSERT INTO education_licences(user_id,product)
    SELECT s.user_id,b.product FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug=s.plan
    JOIN education_membership_benefits b ON b.tier_id=mp.tier_id JOIN profiles p ON p.id=s.user_id
    WHERE s.user_id=$1 AND s.status IN (${subscriptionAccessStates}) ON CONFLICT DO NOTHING`, [userId]);
}

// Stripe keeps a subscription past_due while it retries a renewal, so access
// continues during that grace period and ends once Stripe cancels or marks it unpaid.
export const subscriptionAccessStates = `'active','trialing','past_due'`;

export const eligible = `WITH access_sources AS (
  SELECT e.user_id,e.product,e.source,e.version_id,e.includes_updates,e.granted_at
  FROM education_entitlements e WHERE e.user_id=$1 AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at > now())
    -- The free guide comes with taking part, so it pauses while someone is
    -- withdrawn and returns when they rejoin. Bought, complimentary and
    -- membership access is never affected by the challenge.
    AND (e.product<>'${FREE_GUIDE}' OR e.source<>'free' OR EXISTS (
      SELECT 1 FROM challenge_participants cp WHERE cp.user_id=e.user_id AND cp.challenge_id='barcode-30' AND cp.status<>'withdrawn'))
  UNION ALL
  SELECT p.id,b.product,'membership',NULL,true,p.created_at FROM profiles p
  JOIN education_membership_benefits b ON b.tier_id=p.membership_tier
  -- Membership benefits never unlock a draft or unreleased publication.
  JOIN education_products ep ON ep.slug=b.product AND (ep.status IN ('published','hidden','archived') OR (ep.status='scheduled' AND ep.releases_at <= now()))
  WHERE p.id=$1 AND p.membership_status='active'
  UNION ALL
  SELECT s.user_id,b.product,'membership',NULL,true,coalesce(s.started_at,s.created_at) FROM membership_subscriptions s
  JOIN membership_plans mp ON mp.slug=s.plan JOIN education_membership_benefits b ON b.tier_id=mp.tier_id
  JOIN education_products ep ON ep.slug=b.product AND (ep.status IN ('published','hidden','archived') OR (ep.status='scheduled' AND ep.releases_at <= now()))
  WHERE s.user_id=$1 AND s.status IN ('active','trialing','past_due')
), eligible_versions AS (
  SELECT s.product,s.source,s.granted_at,v.id AS version_id,v.edition,v.page_count,v.published_at,v.asset_key,v.changes
  FROM access_sources s LEFT JOIN education_versions pinned ON pinned.id=s.version_id
  JOIN education_versions v ON v.product=s.product AND v.published_at <= now()
    AND (v.id=s.version_id OR (s.includes_updates AND (s.version_id IS NULL OR v.published_at>=pinned.published_at)))
)`;

export const catalogueProjection = `p.slug,p.category,c.name AS category_name,p.title,p.author,p.summary,p.description,p.author_bio,p.audience,p.includes,p.terms,p.format,
  p.online,p.downloadable,p.printable,p.watermark,p.featured,p.price_type,p.position,
  (p.cover_key IS NOT NULL) AS has_cover,(p.sample_key IS NOT NULL AND p.preview_enabled) AS has_sample,
  v.edition,coalesce(price.amount,0) AS amount,coalesce(price.currency,'gbp') AS currency,
  (price.stripe_price IS NOT NULL AND v.id IS NOT NULL) AS payment_configured`;
export const catalogueJoins = `JOIN education_categories c ON c.slug=p.category
  LEFT JOIN LATERAL (SELECT * FROM education_versions WHERE product=p.slug AND published_at <= now() ORDER BY published_at DESC LIMIT 1) v ON true
  LEFT JOIN education_prices price ON price.product=p.slug AND price.active AND price.livemode=$1`;

export async function audit(execute, actor, action, resource = null, detail = {}) {
  await execute('INSERT INTO education_audit (actor,action,resource,detail) VALUES($1,$2,$3,$4)', [actor,action,resource,JSON.stringify(detail)]);
}
