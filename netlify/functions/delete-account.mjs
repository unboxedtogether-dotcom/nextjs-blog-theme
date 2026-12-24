import { admin, getUser, verifyRequestOrigin } from '@netlify/identity';
import { privateHandler } from './_shared/private-handler.mjs';
import { getDatabase } from '@netlify/database';
import { avatarKey, avatarStore } from './_shared/avatar-store.mjs';
import { stripeClient } from './_shared/education-payment.mjs';

const db = getDatabase();
const billingStates = ['active', 'trialing', 'past_due', 'incomplete', 'unpaid', 'paused'];

// A deleted member can no longer sign in to cancel, so any paid membership
// is cancelled in Stripe first. If that cannot be done, the account is kept
// and the member is asked to contact support, so nobody is billed for an
// account that no longer exists.
async function cancelBilling(userId) {
  const rows = await db.sql`SELECT id, stripe_subscription, livemode FROM membership_subscriptions
    WHERE user_id = ${userId} AND stripe_subscription IS NOT NULL AND status = ANY(${billingStates})`;
  if (!rows.length) return true;
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key) return false;
  const keyLive = key.startsWith('sk_live_') || key.startsWith('rk_live_');
  if (rows.some((row) => row.livemode !== keyLive)) return false;
  const stripe = stripeClient();
  for (const row of rows) {
    const subscription = await stripe.subscriptions.retrieve(row.stripe_subscription);
    if (!['canceled', 'incomplete_expired'].includes(subscription.status)) await stripe.subscriptions.cancel(row.stripe_subscription);
    await db.sql`UPDATE membership_subscriptions SET status = 'canceled', canceled_at = coalesce(canceled_at, now()), ended_at = coalesce(ended_at, now()), updated_at = now() WHERE id = ${row.id}`;
  }
  return true;
}

async function deleteAccount(request) {
  if (request.method !== 'DELETE') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  verifyRequestOrigin(request);
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to continue.' }, { status: 401 });
  const body = await request.json();
  if (body.confirmation !== 'DELETE MY ACCOUNT') {
    return Response.json({ error: 'Type DELETE MY ACCOUNT to confirm.' }, { status: 422 });
  }

  const billingStopped = await cancelBilling(user.id).catch((error) => {
    console.error('Account deletion: membership cancellation failed', error?.type || 'SERVICE_ERROR', error?.code || '');
    return false;
  });
  if (!billingStopped) {
    return Response.json({ error: 'We could not cancel your paid membership automatically, so your account has not been deleted. Please cancel it in My Account or contact support@unboxedtogether.com.' }, { status: 409 });
  }

  await avatarStore().delete(avatarKey(user.id));
  await db.sql`DELETE FROM profiles WHERE id = ${user.id}`;
  await admin.deleteUser(user.id);
  // Another open tab may have recreated the profile just before the login went.
  await db.sql`DELETE FROM profiles WHERE id = ${user.id}`;
  return new Response(null, { status: 204 });
}

export default privateHandler('Account deletion', deleteAccount);

export const config = { path: '/api/account' };
