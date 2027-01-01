import { GUIDE_TAX_CODE } from './guide-tax.mjs';

export const FOOD_GUIDE = 'food-intelligence-beyond-the-label';
const productId = 'prod_unboxed_food_intelligence_guide';
const normalise = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');

// Make the setup safe to repeat after a lost response. Avoid attaching any
// existing manually created product without an administrator verifying its IDs.
export async function foodPrice(stripe, title, amount, live) {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10000000 || !title?.trim() || typeof live !== 'boolean') {
    throw new Error('Invalid price request');
  }
  let product;
  try {
    product = await stripe.products.retrieve(productId);
  } catch (error) {
    if (error.code !== 'resource_missing') throw error;
    for await (const entry of stripe.products.list({active:true,limit:100})) {
      if (entry.metadata?.publication === FOOD_GUIDE || normalise(entry.name)===normalise(title)) {
        throw new Error('Check the existing product in Stripe');
      }
    }
    product = await stripe.products.create({
      id:productId, name:title, tax_code:GUIDE_TAX_CODE, metadata:{publication:FOOD_GUIDE}
    },{idempotencyKey:FOOD_GUIDE+'-product-v2'});
  }
  if (product.id !== productId || product.metadata?.publication !== FOOD_GUIDE ||
      product.name !== title || !product.active || product.livemode !== live) {
    throw new Error('Check the existing product in Stripe');
  }
  if (!product.tax_code) await stripe.products.update(productId, {tax_code:GUIDE_TAX_CODE});
  for await (const item of stripe.prices.list({product:productId,active:true,currency:'gbp',type:'one_time',limit:100})) {
    if (item.unit_amount===amount && item.billing_scheme==='per_unit' && item.livemode===live && item.product===productId) {
      return {product:productId,price:item.id};
    }
  }
  const created = await stripe.prices.create({
    product:productId, currency:'gbp', unit_amount:amount, metadata:{publication:FOOD_GUIDE}
  },{idempotencyKey:FOOD_GUIDE+'-gbp-'+amount+'-v1'});
  return {product:productId,price:created.id};
}
