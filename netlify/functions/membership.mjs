import { getUser } from '@netlify/identity';
import { ensureProfile } from './_shared/member-access.mjs';
import { canCheckout, deployContext, isSameOrigin, json, liveCheckoutEnabled, query, safeSlug } from './_shared/education.mjs';
import { stripeClient } from './_shared/education-payment.mjs';
import { ensureSandboxCatalogue } from './_shared/sandbox-catalogue.mjs';
import { memberSubscription, planJoins, planProjection, portalSession, setCancelAtPeriodEnd, subscribe } from './_shared/membership-payment.mjs';

export default async function membership(request, context) {
  const url = new URL(request.url);
  const [, , , action] = url.pathname.split('/');
  const deployment = deployContext(context);
  const live = liveCheckoutEnabled(deployment);
  const checkout = canCheckout(deployment);
  try {
    await ensureSandboxCatalogue(deployment);
    if (request.method === 'GET' && action === 'plans') {
      // Only published plans with a price for this environment are listed,
      // so a draft or sandbox-only plan is never offered on production.
      const plans = await query(`SELECT ${planProjection},(price.stripe_price IS NOT NULL) AS payment_configured
        FROM membership_plans mp ${planJoins} WHERE mp.status='published' AND price.id IS NOT NULL ORDER BY mp.position,mp.name`, [live]);
      const user = await getUser();
      const subscription = user ? await memberSubscription(user.id, live) : null;
      return json({ plans, checkout, live, signedIn: Boolean(user), subscription });
    }
    const user = await getUser();
    if (!user) return json({ error: 'Please log in.' }, 401);
    await ensureProfile(user);
    if (request.method === 'GET' && action === 'status') {
      const subscription = await memberSubscription(user.id, live);
      const invoices = await query(`SELECT i.id,i.number,i.status,i.amount_paid,i.amount_refunded,i.currency,i.hosted_invoice_url,i.period_start,i.period_end,i.paid_at,i.created_at,mp.name
        FROM membership_invoices i JOIN membership_subscriptions s ON s.id=i.subscription_id JOIN membership_plans mp ON mp.slug=s.plan
        WHERE i.user_id=$1 AND i.livemode=$2 ORDER BY coalesce(i.paid_at,i.created_at) DESC LIMIT 100`, [user.id, live]);
      const included = subscription && ['active', 'trialing', 'past_due'].includes(subscription.status)
        ? await query(`SELECT p.slug,p.title FROM membership_plans mp JOIN education_membership_benefits b ON b.tier_id=mp.tier_id JOIN education_products p ON p.slug=b.product WHERE mp.slug=$1 ORDER BY p.title`, [subscription.plan])
        : [];
      return json({ subscription, invoices, included, checkout, live });
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (!isSameOrigin(request)) return json({ error: 'Invalid origin.' }, 403);
    if (!checkout) return json({ error: 'Membership payments are not enabled.' }, 503);
    const body = await request.json().catch(() => ({}));
    const stripe = stripeClient();
    if (action === 'subscribe') {
      if (!safeSlug(body.plan) || body.accept !== true) return json({ error: 'Review and accept the membership terms before continuing.' }, 400);
      const [{ email_verified_at: verified } = {}] = await query('SELECT email_verified_at FROM profiles WHERE id=$1', [user.id]);
      if (!user.confirmedAt && !verified) return json({ error: 'Confirm your email address before joining a paid membership.' }, 403);
      const result = await subscribe(stripe, user, body.plan, url.origin, deployment);
      return json(result, result.status || 200);
    }
    if (action === 'cancel' || action === 'resume') {
      const result = await setCancelAtPeriodEnd(stripe, live, user.id, action === 'cancel', user.id);
      return result ? json({ ok: true, status: result.status }) : json({ error: 'No active membership was found.' }, 404);
    }
    if (action === 'portal') {
      const portal = await portalSession(stripe, live, user.id, url.origin);
      return portal ? json({ url: portal }) : json({ error: 'There is no billing account for this membership yet.' }, 404);
    }
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    console.error('Membership request failed', error?.type || 'SERVICE_ERROR', error?.code || '', error?.requestId || '');
    return json({ error: 'Membership services are temporarily unavailable. Please try again or contact support.' }, 503);
  }
}

export const config = { path: '/api/membership/*' };
