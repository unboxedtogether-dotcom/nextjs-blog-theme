-- Live Stripe prices for the Complete Guide and Tier 1, created in the
-- Unboxed Together Ltd live account. These rows are only read when live
-- checkout is approved in production. Products and plans keep their current
-- publication status: an admin publishes them from the team area, which
-- re-verifies each price with Stripe first.

INSERT INTO education_prices (product, amount, currency, stripe_product, stripe_price, livemode)
SELECT '30-day-barcode-challenge-complete-guide', 499, 'gbp', 'prod_VoeVHqpIwI3RHi', 'price_1Un1CkAjENLp3VjkF1SgBTTw', true
WHERE EXISTS (SELECT 1 FROM education_products WHERE slug = '30-day-barcode-challenge-complete-guide')
  AND NOT EXISTS (SELECT 1 FROM education_prices WHERE product = '30-day-barcode-challenge-complete-guide' AND livemode AND active);

INSERT INTO membership_plan_prices (plan, amount, currency, billing_interval, stripe_product, stripe_price, livemode)
SELECT 'tier-1', 499, 'gbp', 'month', 'prod_VnU2Q9oINPvOcT', 'price_1Ult45AjENLp3VjkaexCNXhO', true
WHERE EXISTS (SELECT 1 FROM membership_plans WHERE slug = 'tier-1')
  AND NOT EXISTS (SELECT 1 FROM membership_plan_prices WHERE plan = 'tier-1' AND livemode AND active);
