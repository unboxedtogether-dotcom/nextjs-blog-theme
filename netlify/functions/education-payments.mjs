import { getUser } from '@netlify/identity';
import { authoriseAdmin, ensureProfile } from './_shared/member-access.mjs';
import { approvedBytes, canCheckout,deployContext, isSameOrigin, json, liveCheckoutEnabled, query, safeSlug } from './_shared/education.mjs';
import { checkout, events, reconcile, reconcileVerifiedPayment, refundOrder, stripeClient } from './_shared/education-payment.mjs';
import { completeSubscriptionCheckout, recordInvoice, recordMembershipCharge, syncSubscription } from './_shared/membership-payment.mjs';

export default async function payments(request,context) {
  if (request.method !== 'POST') return json({error:'Method not allowed.'},405);
  const url = new URL(request.url);
  const [, , , action] = url.pathname.split('/');
  const deployment=deployContext(context);
  // Webhooks are processed whenever Stripe credentials exist, even if the
  // checkout switch is turned off, so cancellations, failed renewals and
  // refunds for existing orders and subscriptions are never dropped.
  // Live events are only accepted on production with a live key.
  const webhookReady = action === 'webhook' && Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  const live=webhookReady ? (deployment === 'production' && process.env.STRIPE_SECRET_KEY.startsWith('sk_live_')) : liveCheckoutEnabled(deployment);
  if (!webhookReady && !canCheckout(deployment)) return json({error:'Checkout is not enabled.'},503);
  try {
    if (action === 'webhook') {
      const stripe = stripeClient();
      let event;
      try {
        event = stripe.webhooks.constructEvent(Buffer.from(await request.arrayBuffer()),request.headers.get('stripe-signature'),process.env.STRIPE_WEBHOOK_SECRET);
      } catch {
        return json({error:'Invalid signature.'},400);
      }
      if (event.livemode !== live || !events.has(event.type)) return json({received:true});
      const item = event.data.object;
      if (event.type.startsWith('checkout.') && item.mode === 'subscription') {
        await completeSubscriptionCheckout(stripe,live,item);
      } else if (event.type.startsWith('checkout.')) {
        if (item.metadata?.education_order) await reconcileVerifiedPayment(stripe,live,item.metadata.education_order,item.id,event);
      } else if (event.type.startsWith('customer.subscription.')) {
        await syncSubscription(stripe,live,item.id);
      } else if (event.type.startsWith('invoice.')) {
        await recordInvoice(stripe,live,item.id);
      } else {
        const intentId = item.payment_intent || (item.charge && (await stripe.charges.retrieve(item.charge)).payment_intent);
        if (intentId) {
          const intent = await stripe.paymentIntents.retrieve(intentId);
          const order = intent.metadata?.education_order;
          if (order) {
            const sessions = await stripe.checkout.sessions.list({payment_intent:intent.id,limit:1});
            if (!sessions.data.length) return json({error:'Checkout not yet available.'},503);
            await reconcileVerifiedPayment(stripe,live,order,sessions.data[0].id,event);
          } else {
            await recordMembershipCharge(stripe,live,intent.id);
          }
        }
      }
      return json({received:true});
    }
    if (!isSameOrigin(request)) return json({error:'Invalid origin.'},403);
    const user = await getUser();
    if (!user) return json({error:'Please log in.'},401);
    if (action === 'reconcile') {
      if (!await authoriseAdmin(user)) return json({error:'Forbidden.'},403);
      const {id} = await request.json();
      return await reconcile(deployment,id,null,null,user.id) ? json({ok:true}) : json({error:'Order not available in this payment environment.'},404);
    }
    if (action === 'refund') {
      if (!await authoriseAdmin(user)) return json({error:'Forbidden.'},403);
      const {id} = await request.json();
      return await refundOrder(deployment,id,user.id) ? json({ok:true}) : json({error:'This order has no refundable payment in this payment environment.'},404);
    }
    if (action !== 'checkout') return json({error:'Not found.'},404);
    const {slug,accept,immediate,cancellation} = await request.json();
    if (!safeSlug(slug) || accept !== true) return json({error:'Review and accept the purchase information before continuing.'},400);
    if (live && (immediate!==true || cancellation!==true)) return json({error:'Confirm both digital delivery statements before continuing.'},400);
    await ensureProfile(user);
    const [{email_verified_at:verified} = {}] = await query('SELECT email_verified_at FROM profiles WHERE id=$1',[user.id]);
    if (!user.confirmedAt && !verified) return json({error:'Confirm your email address before purchasing.'},403);
    const result = await checkout(user,slug,url.origin,approvedBytes,{immediate:immediate===true,cancellation:cancellation===true},deployment);
    return json(result,result.status || 200);
  } catch (error) {
    console.error('Payment request failed', error?.type || 'SERVICE_ERROR', error?.code || '', error?.requestId || '');
    return json({error:'Payment could not be processed. Please try again or contact support.'},503);
  }
}

export const config = { path:'/api/education-payments/*' };
