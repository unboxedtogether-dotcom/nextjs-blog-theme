-- Paid membership plans and Stripe subscriptions.
--
-- A plan sells one membership tier on a recurring price. Content included
-- with a tier keeps using education_membership_benefits, so new tiers,
-- courses and publications reuse the same entitlement rules. A paid
-- subscription never changes profiles.membership_tier, which stays under
-- the team's manual control; access comes from the subscription record.
-- Every Stripe-linked row records livemode so sandbox and live data can
-- never be mistaken for each other.

INSERT INTO membership_tiers (id, name) VALUES ('tier-1', 'Tier 1 Member') ON CONFLICT (id) DO NOTHING;

CREATE TABLE membership_plans (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  tier_id text NOT NULL REFERENCES membership_tiers,
  name text NOT NULL,
  summary text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  terms text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','hidden','archived')),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE membership_plan_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan text NOT NULL REFERENCES membership_plans,
  amount integer NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency ~ '^[a-z]{3}$'),
  billing_interval text NOT NULL DEFAULT 'month' CHECK (billing_interval IN ('month','year')),
  stripe_product text, stripe_price text,
  livemode boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX membership_plan_price_active ON membership_plan_prices (plan, livemode) WHERE active;

CREATE TABLE membership_stripe_customers (
  user_id text NOT NULL,
  livemode boolean NOT NULL,
  stripe_customer text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, livemode)
);

CREATE TABLE membership_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  plan text NOT NULL REFERENCES membership_plans,
  price_id uuid NOT NULL REFERENCES membership_plan_prices,
  livemode boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','incomplete','incomplete_expired','trialing','active','past_due','unpaid','canceled','paused','expired')),
  checkout_session text UNIQUE,
  stripe_customer text,
  stripe_subscription text UNIQUE,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  current_period_end timestamptz,
  started_at timestamptz,
  canceled_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_subscriptions_member ON membership_subscriptions (user_id, created_at DESC);
CREATE INDEX membership_subscriptions_active ON membership_subscriptions (user_id) WHERE status IN ('active','trialing','past_due');

CREATE TABLE membership_invoices (
  id text PRIMARY KEY,
  subscription_id uuid NOT NULL REFERENCES membership_subscriptions,
  user_id text NOT NULL,
  livemode boolean NOT NULL,
  number text,
  status text NOT NULL,
  amount_paid integer NOT NULL DEFAULT 0,
  amount_refunded integer NOT NULL DEFAULT 0,
  currency text NOT NULL,
  payment_intent text,
  hosted_invoice_url text,
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX membership_invoices_member ON membership_invoices (user_id, created_at DESC);
CREATE INDEX membership_invoices_intent ON membership_invoices (payment_intent);

-- Tier 1 starts as a draft with a catalogue price only. It is published per
-- environment from the team area once a verified Stripe price is attached.
INSERT INTO membership_plans (slug, tier_id, name, summary, description, terms, status, position) VALUES
('tier-1', 'tier-1', 'Tier 1 Membership',
 'Monthly membership that includes the 30-Day Barcode Challenge Complete Guide.',
 'Support Unboxed Together and unlock member publications. Tier 1 includes the 30-Day Barcode Challenge Complete Guide in your library for as long as your membership is active. Everything in the free membership stays free.',
 'Recurring monthly subscription of £4.99, billed in advance until you cancel. Cancel at any time from My Membership; you keep access until the end of the period you have paid for. Included publications are available while the membership is active. Requires an Unboxed Together account and internet access. Statutory rights are not affected.',
 'draft', 0);
INSERT INTO membership_plan_prices (plan, amount, currency, billing_interval) VALUES ('tier-1', 499, 'gbp', 'month');
INSERT INTO education_membership_benefits (tier_id, product)
SELECT 'tier-1', slug FROM education_products WHERE slug = '30-day-barcode-challenge-complete-guide'
ON CONFLICT DO NOTHING;
