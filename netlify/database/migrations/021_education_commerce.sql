CREATE TABLE education_categories (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), name text NOT NULL
);
INSERT INTO education_categories VALUES ('free-resources','Free Resources'), ('guides','Guides & Publications'), ('food-education','Food & Nutritional Education'), ('wellbeing','Neurodivergence & Wellbeing'), ('workbooks','Workbooks & Practical Tools'), ('professional','Professional Education'), ('training','Training Programmes'), ('certification','Certification Programmes');

CREATE TABLE education_products (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category text NOT NULL REFERENCES education_categories, title text NOT NULL, author text NOT NULL,
  summary text NOT NULL, description text NOT NULL, audience text NOT NULL DEFAULT '', includes text NOT NULL DEFAULT '',
  author_bio text NOT NULL DEFAULT '', terms text NOT NULL DEFAULT '', format text NOT NULL DEFAULT 'Digital guide',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','published','hidden','archived')),
  releases_at timestamptz, price_type text NOT NULL CHECK (price_type IN ('free','paid')),
  online boolean NOT NULL DEFAULT true, downloadable boolean NOT NULL DEFAULT false,
  printable boolean NOT NULL DEFAULT false, watermark boolean NOT NULL DEFAULT true,
  complimentary boolean NOT NULL DEFAULT false, updates_included boolean NOT NULL DEFAULT false,
  preview_enabled boolean NOT NULL DEFAULT false, cover_key text, sample_key text,
  featured boolean NOT NULL DEFAULT false, position integer NOT NULL DEFAULT 0,
  CHECK (online OR downloadable), CHECK (status <> 'scheduled' OR releases_at IS NOT NULL)
);
CREATE TABLE education_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product text NOT NULL REFERENCES education_products,
  amount integer NOT NULL CHECK (amount > 0), currency text NOT NULL CHECK (currency ~ '^[a-z]{3}$'),
  stripe_product text, stripe_price text, livemode boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX education_price_active ON education_prices (product, livemode) WHERE active;
CREATE TABLE education_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product text NOT NULL REFERENCES education_products,
  edition text NOT NULL, asset_key text NOT NULL, sha256 text, page_count integer NOT NULL CHECK(page_count > 0),
  uploaded_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz, uploaded_by text,
  changes text NOT NULL DEFAULT '', UNIQUE (product, edition), UNIQUE (product, id)
);
CREATE TABLE education_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','paid','failed','expired','refunded','disputed','partially_refunded')),
  livemode boolean NOT NULL DEFAULT false, checkout_session text UNIQUE, payment_intent text UNIQUE,
  charge text UNIQUE, receipt_url text, refunded integer NOT NULL DEFAULT 0, discount integer NOT NULL DEFAULT 0,
  immediate_access_consented_at timestamptz, cancellation_acknowledged_at timestamptz,
  paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX education_orders_member ON education_orders(user_id, created_at DESC);
CREATE TABLE education_order_items (
  order_id uuid PRIMARY KEY REFERENCES education_orders, product text NOT NULL REFERENCES education_products,
  version_id uuid NOT NULL, price_id uuid NOT NULL REFERENCES education_prices,
  title text NOT NULL, terms text NOT NULL, amount integer NOT NULL, currency text NOT NULL, updates_included boolean NOT NULL DEFAULT false,
  FOREIGN KEY(product, version_id) REFERENCES education_versions(product, id)
);
CREATE TABLE education_checkout_locks (
  user_id text NOT NULL, product text NOT NULL REFERENCES education_products, order_id uuid NOT NULL REFERENCES education_orders,
  PRIMARY KEY(user_id, product)
);
CREATE TABLE education_licences (
  user_id text NOT NULL REFERENCES profiles ON DELETE CASCADE, product text NOT NULL REFERENCES education_products,
  reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), PRIMARY KEY(user_id, product)
);
CREATE TABLE education_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id text NOT NULL, product text NOT NULL,
  source text NOT NULL CHECK (source IN ('free','purchase','complimentary','membership','course')),
  source_ref text NOT NULL, version_id uuid, includes_updates boolean NOT NULL DEFAULT false,
  granted_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz, revoked_at timestamptz, granted_by text, reason text,
  FOREIGN KEY (user_id, product) REFERENCES education_licences ON DELETE CASCADE,
  FOREIGN KEY (product, version_id) REFERENCES education_versions(product,id),
  UNIQUE(user_id, product, source, source_ref)
);
CREATE INDEX education_active_member ON education_entitlements(user_id, product) WHERE revoked_at IS NULL;
CREATE TABLE education_membership_benefits (
  tier_id text NOT NULL REFERENCES membership_tiers, product text NOT NULL REFERENCES education_products, PRIMARY KEY(tier_id, product)
);
CREATE TABLE education_reader_state (
  user_id text NOT NULL REFERENCES profiles ON DELETE CASCADE, version_id uuid NOT NULL REFERENCES education_versions,
  page integer NOT NULL CHECK (page > 0), furthest integer NOT NULL CHECK (furthest > 0), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id, version_id)
);
CREATE TABLE education_reader_marks (
  user_id text NOT NULL REFERENCES profiles ON DELETE CASCADE, version_id uuid NOT NULL REFERENCES education_versions,
  page integer NOT NULL CHECK (page > 0), bookmarked boolean NOT NULL DEFAULT false, note text NOT NULL DEFAULT '',
  PRIMARY KEY(user_id, version_id, page)
);
ALTER TABLE education_reader_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE education_reader_marks ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON education_reader_state,education_reader_marks TO unboxed_member_access;
CREATE POLICY education_reader_state_owner ON education_reader_state
  USING (user_id=nullif(current_setting('app.current_user_id',true),''))
  WITH CHECK (user_id=nullif(current_setting('app.current_user_id',true),''));
CREATE POLICY education_reader_marks_owner ON education_reader_marks
  USING (user_id=nullif(current_setting('app.current_user_id',true),''))
  WITH CHECK (user_id=nullif(current_setting('app.current_user_id',true),''));
CREATE TABLE education_stripe_events (id text PRIMARY KEY, type text NOT NULL, processed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE education_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor text, action text NOT NULL,
  resource text, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE education_reader_limits (
  user_id text PRIMARY KEY REFERENCES profiles ON DELETE CASCADE, bucket bigint NOT NULL, requests integer NOT NULL
);
CREATE TABLE education_navigation (id boolean PRIMARY KEY DEFAULT true CHECK(id), links jsonb NOT NULL);
CREATE TABLE education_campaigns (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), product text NOT NULL REFERENCES education_products,
  headline text NOT NULL, description text NOT NULL, enabled boolean NOT NULL DEFAULT false,
  starts_at timestamptz, ends_at timestamptz, priority integer NOT NULL DEFAULT 0,
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all','guests','members')), paths text[] NOT NULL DEFAULT '{}',
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

INSERT INTO education_products (slug,category,title,author,summary,description,status,price_type,downloadable,printable,watermark,featured,terms)
VALUES
('barcode-free-information-guide','free-resources','Barcode Challenge — Free Information Guide','Unboxed Together','Start here: two printable pages that introduce the free challenge.','Find out why the challenge exists and what you need to get started. Join the free challenge to add the guide to your account.','published','free',true,true,false,false,'Free to obtain. Printing is permitted for personal use.'),
('30-day-barcode-challenge-complete-guide','guides','30-Day Barcode Challenge Complete Guide','Unboxed Together','A practical educational companion to the free 30-Day Barcode Challenge.','Go beyond the Free Information Guide with a comprehensive companion for exploring what is in the foods you buy. The challenge is free to join and this guide is optional.','draft','paid',false,false,true,true,'One-off purchase, for individual use. Requires an Unboxed Together account and internet access. Read in Unboxed Reader; PDF downloading and reader printing controls are not offered. No subscription or separate access expiry. Copyright Unboxed Together Ltd. Statutory rights are not affected.');
UPDATE education_products SET complimentary=true WHERE price_type='paid';
UPDATE education_products SET cover_key='art/complete-guide-v1-3-cover.png',
  audience='For adults following the free challenge who want a structured companion for reading food labels and building everyday food habits.',
  includes='A daily routine and four weeks of learning. Topics include protein, carbohydrates and fibre, fats and water, vitamins and minerals, and building a practical plate.',
  author_bio='Published by Unboxed Together, the team behind the 30-Day Barcode Challenge.'
WHERE slug='30-day-barcode-challenge-complete-guide';
INSERT INTO education_prices (product, amount,currency) VALUES ('30-day-barcode-challenge-complete-guide',499,'gbp');
INSERT INTO education_versions (product,edition,asset_key,sha256,page_count,published_at,changes) VALUES
('barcode-free-information-guide','2026 edition','builtin-free',NULL,2,now(),'Existing Free Information Guide'),
('30-day-barcode-challenge-complete-guide','1.3','complete-guide-v1-3','1aabbc4f80054d1c3b70880bb47068132f539125f27950e82603a154cdd36804',29,now(),'Approved Complete Guide supplied by Unboxed Together');
INSERT INTO education_licences (user_id,product)
SELECT user_id,'barcode-free-information-guide' FROM challenge_participants WHERE challenge_id='barcode-30' AND first_guide_download_at IS NOT NULL;
INSERT INTO education_entitlements (user_id,product,source,source_ref,version_id,includes_updates,granted_at)
SELECT participants.user_id, versions.product, 'free','challenge-guide',versions.id,true,participants.first_guide_download_at
FROM challenge_participants participants CROSS JOIN education_versions versions
WHERE participants.challenge_id='barcode-30' AND participants.first_guide_download_at IS NOT NULL AND versions.product='barcode-free-information-guide';
INSERT INTO education_campaigns (id,product,headline,description,enabled) VALUES
('complete-guide','30-day-barcode-challenge-complete-guide','Ready to unbox your food?','Go beyond the Free Information Guide with our practical companion to the free 30-Day Barcode Challenge.',true);

ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check CHECK (kind IN ('interest_confirmation','member_welcome','checkin_reminder','welcome_reminder','friend_referral','baseline_reminder','food_network_admin_notice','supplier_application_received','challenge_reminder','education_purchase','education_refund'));
