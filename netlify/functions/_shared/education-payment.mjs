import Stripe from 'stripe';
import { audit, canCheckout, eligible, grant, liveCheckoutEnabled, publicProduct, query, transaction, uuid } from './education.mjs';
import { deliverQueuedEmails } from './email.mjs';

import { membershipEvents } from './membership-payment.mjs';

export const events = new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','charge.refunded','charge.dispute.created','charge.dispute.updated','charge.dispute.closed',...membershipEvents]);
export const stripeClient = () => new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 1, timeout: 8000 });

export async function verifyPrice(stripe, product, item, amount, currency, live) {
  const price = await stripe.prices.retrieve(item, { expand: ['product'] });
  if (!price.active || price.type !== 'one_time' || price.billing_scheme !== 'per_unit' || price.unit_amount !== amount || price.currency !== currency || price.product.id !== product || !price.product.active || price.livemode !== live) throw new Error('Stripe price does not match the approved one-off product price.');
  return price;
}

// Digital Books - downloaded - non subscription - with limited rights.
export const GUIDE_TAX_CODE = 'txcd_10302001';

export async function prepareGuideSandboxPrice(stripe, title) {
  const productId = 'prod_unboxed_barcode_complete_guide';
  let product;
  try {
    product = await stripe.products.retrieve(productId);
  } catch (error) {
    if (error.code !== 'resource_missing') throw error;
    product = await stripe.products.create({ id: productId, name: title, tax_code: GUIDE_TAX_CODE, default_price_data: { unit_amount: 499, currency: 'gbp' } },
      { idempotencyKey: 'unboxed-barcode-complete-guide-gbp-499-v1' });
  }
  // Stripe Managed Payments refuses checkout for products without a tax code.
  if (!product.tax_code) product = await stripe.products.update(productId, { tax_code: GUIDE_TAX_CODE });
  const priceId = typeof product.default_price === 'string' ? product.default_price : product.default_price?.id;
  if (product.livemode !== false || !priceId) throw new Error('The sandbox guide product has no usable default price.');
  await verifyPrice(stripe, productId, priceId, 499, 'gbp', false);
  return { stripe_product: productId, stripe_price: priceId };
}

export async function checkout(user, slug, origin, assetReady, consent, context) {
  if (!canCheckout(context)) return { error:'Checkout is not enabled.',status:503 };
  const live = liveCheckoutEnabled(context);
  const stripe = stripeClient();
  const order = await transaction(async (execute) => {
    await execute('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`education:${user.id}:${slug}`]);
    const [owned] = await execute(`${eligible} SELECT 1 FROM eligible_versions WHERE product=$2 LIMIT 1`, [user.id,slug]);
    if (owned) return { owned:true };
    const [product] = await execute(`SELECT p.slug,p.title,p.terms,p.updates_included,price.id AS price_id,price.amount,price.currency,price.stripe_price,price.stripe_product,v.id AS version_id,v.asset_key,v.sha256
      FROM education_products p JOIN education_prices price ON price.product=p.slug AND price.active AND price.livemode=$2
      JOIN LATERAL (SELECT * FROM education_versions WHERE product=p.slug AND published_at<=now() ORDER BY published_at DESC LIMIT 1) v ON true
      WHERE p.slug=$1 AND ${publicProduct} AND p.price_type='paid' AND price.stripe_price IS NOT NULL AND price.stripe_product IS NOT NULL`,[slug,live]);
    if (!product || !await assetReady(product)) return null;
    const [pending] = await execute(`SELECT o.*,i.amount,i.currency,price.stripe_price,price.stripe_product,i.product
      FROM education_checkout_locks l JOIN education_orders o ON o.id=l.order_id JOIN education_order_items i ON i.order_id=o.id JOIN education_prices price ON price.id=i.price_id
      WHERE l.user_id=$1 AND l.product=$2 AND o.state='pending' AND o.livemode=$3`,[user.id,slug,live]);
    if (pending) return pending;
    const [created] = await execute('INSERT INTO education_orders(user_id,livemode,immediate_access_consented_at,cancellation_acknowledged_at) VALUES($1,$2,CASE WHEN $3 THEN now() END,CASE WHEN $4 THEN now() END) RETURNING *',[user.id,live,consent.immediate,consent.cancellation]);
    await execute(`INSERT INTO education_order_items(order_id,product,version_id,price_id,title,terms,amount,currency,updates_included) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[created.id,slug,product.version_id,product.price_id,product.title,product.terms,product.amount,product.currency,product.updates_included]);
    await execute(`INSERT INTO education_checkout_locks(user_id,product,order_id) VALUES($1,$2,$3) ON CONFLICT(user_id,product) DO UPDATE SET order_id=EXCLUDED.order_id`,[user.id,slug,created.id]);
    return { ...product,...created };
  });
  if (!order) return { error:'This product is not available for purchase.',status:404 };
  if (order.owned) return order;
  let session;
  if (order.checkout_session) {
    session = await stripe.checkout.sessions.retrieve(order.checkout_session);
    if (session.status === 'expired') {
      await reconcile(context,order.id,session.id);
      return { error:'The previous checkout expired. Select Buy Now to try again.',status:409 };
    }
    if (session.status !== 'open') return { pending:true, order:order.id };
  } else {
    if (Date.now()-new Date(order.created_at).getTime() > 23*60*60*1000) return { error:'This checkout needs a review. Please contact support.',status:409 };
    await verifyPrice(stripe,order.stripe_product,order.stripe_price,order.amount,order.currency,live);
    const destination = `/education/${slug}`;
    try {
      session = await stripe.checkout.sessions.create({ mode:'payment',customer_email:user.email || undefined,
        line_items:[{price:order.stripe_price,quantity:1}], client_reference_id:order.id, metadata:{education_order:order.id},
        payment_intent_data:{metadata:{education_order:order.id}}, success_url:`${origin}${destination}?payment=processing`,cancel_url:`${origin}${destination}?payment=cancelled`,
      },{ idempotencyKey:`education-${order.id}-v2` });
    } catch (error) {
      // Stripe replays a refused request for the same key, so a refused
      // order is closed and the next attempt starts a fresh one.
      if (error?.type === 'StripeInvalidRequestError') await query(`UPDATE education_orders SET state='failed',updated_at=now() WHERE id=$1 AND state='pending' AND checkout_session IS NULL`,[order.id]);
      throw error;
    }
    await query(`UPDATE education_orders SET checkout_session=$2,updated_at=now() WHERE id=$1 AND (checkout_session IS NULL OR checkout_session=$2)`,[order.id,session.id]);
  }
  return session.url ? { url:session.url, order:order.id } : { pending:true, order:order.id };
}

async function enqueue(execute, order, kind, email) {
  if (!email) return null;
  const payload = { title:order.title,amount:order.amount,refunded:order.refunded || 0,currency:order.currency,reference:order.id,terms:order.terms,test:!order.livemode,immediate:Boolean(order.immediate_access_consented_at),cancellation:Boolean(order.cancellation_acknowledged_at) };
  const [message] = await execute(`INSERT INTO email_outbox (kind,to_email,user_id,payload,idempotency_key,requested_by)
    SELECT $1,$2,id,$3,$4,'system' FROM profiles WHERE id=$5 ON CONFLICT DO NOTHING RETURNING id`,[kind,email,JSON.stringify(payload),`${kind}:${order.id}`,order.user_id]);
  if (message) await execute(`INSERT INTO email_events(outbox_id,event_type,actor) VALUES($1,'queued','system')`,[message.id]);
  return message?.id;
}

// Full refund of a one-off order from the team area. The webhook and the
// reconcile below both withdraw access for that order once Stripe confirms it.
export async function refundOrder(context,orderId,actor) {
  if (!canCheckout(context) || !uuid(orderId)) return false;
  const live = liveCheckoutEnabled(context);
  const [order] = await query(`SELECT id,payment_intent,checkout_session,refunded,state FROM education_orders WHERE id=$1 AND livemode=$2`,[orderId,live]);
  if (!order?.payment_intent || !['paid','partially_refunded'].includes(order.state)) return false;
  const stripe = stripeClient();
  await stripe.refunds.create({payment_intent:order.payment_intent,metadata:{education_order:order.id}},{idempotencyKey:`education-refund-${order.id}`});
  await audit(query,actor,'order_refunded',order.id);
  await reconcileVerifiedPayment(stripe,live,order.id,order.checkout_session,null,actor);
  return true;
}

export async function reconcile(context,orderId, sessionId, event = null, actor = null) {
  if (!canCheckout(context)) return false;
  return reconcileVerifiedPayment(stripeClient(),liveCheckoutEnabled(context),orderId,sessionId,event,actor);
}

export async function reconcileVerifiedPayment(stripe,live,orderId,sessionId,event=null,actor=null) {
  if (!uuid(orderId)) return false;
  const emails = await transaction(async (execute) => {
    const [order] = await execute(`SELECT o.*,i.product,i.title,i.amount,i.currency,i.version_id,i.terms,i.updates_included,
      price.stripe_price,profile.account_email,profile.id AS profile_id FROM education_orders o JOIN education_order_items i ON i.order_id=o.id
      JOIN education_prices price ON price.id=i.price_id JOIN education_products p ON p.slug=i.product LEFT JOIN profiles profile ON profile.id=o.user_id
      WHERE o.id=$1 FOR UPDATE OF o`,[orderId]);
    if (!order || order.livemode !== live) return null;
    if (event) {
      const [recorded] = await execute(`INSERT INTO education_stripe_events (id,type) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`,[event.id,event.type]);
      if (!recorded) return [];
    }
    let reference = order.checkout_session || sessionId;
    if (!reference && order.payment_intent) reference = (await stripe.checkout.sessions.list({ payment_intent:order.payment_intent,limit:1 })).data[0]?.id;
    if (!reference) throw new Error('Missing checkout session');
    const session = await stripe.checkout.sessions.retrieve(reference,{expand:['payment_intent.latest_charge','line_items']});
    const line = session.line_items?.data;
    if (session.metadata?.education_order !== order.id || session.client_reference_id !== order.id || session.mode !== 'payment' || session.livemode !== order.livemode || session.amount_total !== order.amount || session.currency !== order.currency || line?.length !== 1 || line[0].quantity !== 1 || line[0].price.id !== order.stripe_price) throw new Error('Checkout verification failed');
    const intent = session.payment_intent;
    const charge = intent?.latest_charge;
    const refunded = charge?.amount_refunded || 0;
    let disputed = false;
    if (charge?.id && (charge.disputed || event?.type.startsWith('charge.dispute.') || order.state === 'disputed')) {
      const disputes = await stripe.disputes.list({charge:charge.id,limit:10});
      disputed = disputes.data.some((item) => !['won','warning_closed','prevented'].includes(item.status));
    }
    const paid = session.payment_status === 'paid' && intent?.status === 'succeeded';
    const state = disputed ? 'disputed' : paid && refunded >= order.amount ? 'refunded' : paid && refunded ? 'partially_refunded' : paid ? 'paid' : session.status === 'expired' ? 'expired' : (event?.type === 'checkout.session.async_payment_failed' || order.state === 'failed') ? 'failed' : 'pending';
    const unlocked = (state === 'paid' || state === 'partially_refunded') && order.profile_id;
    await execute(`UPDATE education_orders SET state=$2,checkout_session=$3,payment_intent=$4,charge=$5,receipt_url=$6,refunded=$7,
      discount=$8,paid_at=CASE WHEN $9 THEN coalesce(paid_at,now()) ELSE paid_at END,updated_at=now() WHERE id=$1`,[order.id,state,session.id,intent?.id || null,charge?.id || null,charge?.receipt_url || null,refunded,session.total_details?.amount_discount || 0,paid]);
    const queued = [];
    if (unlocked) {
      await grant(execute,{userId:order.user_id,product:order.product,source:'purchase',sourceRef:order.id,version:order.version_id,updates:order.updates_included});
      await execute(`UPDATE education_entitlements SET revoked_at=NULL WHERE user_id=$1 AND product=$2 AND source='purchase' AND source_ref=$3`,[order.user_id,order.product,order.id]);
      queued.push(await enqueue(execute,order,'education_purchase',order.account_email));
    }
    if (state === 'refunded' || state === 'disputed') {
      await execute(`UPDATE education_entitlements SET revoked_at=coalesce(revoked_at,now()) WHERE user_id=$1 AND product=$2 AND source='purchase' AND source_ref=$3`,[order.user_id,order.product,order.id]);
      if (state === 'refunded') queued.push(await enqueue(execute,{...order,refunded},'education_refund',order.account_email));
    }
    if (actor || state !== order.state) await audit(execute,actor,'payment_reconciled',order.id,{state});
    return queued.filter(Boolean);
  });
  if (emails?.length) await deliverQueuedEmails({ids:emails}).catch(() => {});
  return Boolean(emails);
}
