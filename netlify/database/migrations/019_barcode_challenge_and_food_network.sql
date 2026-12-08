-- The 30-Day Barcode Challenge and the Unboxed Together Local Food Network.
--
-- Purely additive: no existing member, questionnaire, score or consent record
-- is changed. Two CHECK constraints are widened (consent types and email kinds).
--
-- Access model (same as the rest of the site):
--   * Member-owned challenge records use Row Level Security and are read and
--     written through the restricted `unboxed_member_access` role, so a member
--     only ever sees their own rows. Allowlisted admins can read them.
--   * Supplier directory, applications and review notes are never readable by
--     the restricted role. Server functions query them as the table owner and
--     only return published, approved suppliers to the public. Admin actions
--     are checked against the Identity `admin` role AND the database allowlist.

-- 1. Challenges. One row per challenge, so guide versions and future
--    challenges never break historical enrolment or download records.
CREATE TABLE challenges (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{3,60}$'),
  name TEXT NOT NULL,
  duration_days SMALLINT NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  current_guide_version TEXT NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO challenges (id, name, duration_days, current_guide_version)
VALUES ('barcode-30', 'The 30-Day Barcode Challenge', 30, 'guide-2026-12');

-- 2. Participants. Exactly one record per member per challenge: joining or
--    downloading again never creates a duplicate.
CREATE TABLE challenge_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL REFERENCES challenges(id),
  status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'scheduled', 'active', 'completed', 'withdrawn')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  first_guide_download_at TIMESTAMPTZ,
  start_date DATE,
  expected_completion_date DATE,
  completed_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  final_assessment_at TIMESTAMPTZ,
  -- Optional check-in reminder emails (still subject to the member's own
  -- reminder settings and to email delivery being configured).
  reminders_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'app', 'admin')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, challenge_id),
  CHECK ((start_date IS NULL) = (expected_completion_date IS NULL)),
  CHECK (expected_completion_date IS NULL OR expected_completion_date >= start_date)
);

CREATE INDEX challenge_participants_challenge_idx ON challenge_participants (challenge_id, status);

-- 3. Content-free event log: enrolment, each guide view/download, start date
--    changes, completion and withdrawal. Kept separately from the participant
--    row so "downloads" and "enrolments" are counted independently.
CREATE TABLE challenge_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL REFERENCES challenges(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'enrolled', 'rejoined', 'guide_downloaded', 'guide_viewed', 'start_date_set', 'start_date_changed',
    'final_assessment_submitted', 'completed', 'withdrawn', 'certificate_downloaded', 'checklist_printed'
  )),
  guide_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX challenge_events_challenge_idx ON challenge_events (challenge_id, event_type, created_at);
CREATE INDEX challenge_events_user_idx ON challenge_events (user_id, created_at DESC);

-- 4. Challenge-specific answers that the existing baseline and weekly
--    check-in do not already hold: optional intentions (why you are taking
--    part) and the Day 30 final assessment. Wellbeing scores stay in the
--    existing weighted progress system.
CREATE TABLE challenge_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL REFERENCES challenges(id),
  response_type TEXT NOT NULL CHECK (response_type IN ('intentions', 'final_assessment')),
  form_version TEXT NOT NULL,
  answers JSONB NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, challenge_id, response_type)
);

-- 5. Testimonials: never public without explicit publication consent AND an
--    administrator's approval.
CREATE TABLE challenge_testimonials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL REFERENCES challenges(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 10 AND 1500),
  display_name TEXT CHECK (display_name IS NULL OR char_length(display_name) <= 60),
  publish_consent BOOLEAN NOT NULL DEFAULT FALSE,
  publish_consent_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'declined', 'withdrawn')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status <> 'approved' OR publish_consent)
);

ALTER TABLE challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenge_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenge_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenge_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenge_testimonials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON challenges, challenge_participants, challenge_events, challenge_responses, challenge_testimonials FROM PUBLIC;

GRANT SELECT ON challenges TO unboxed_member_access;
GRANT SELECT, INSERT, UPDATE ON challenge_participants TO unboxed_member_access;
GRANT SELECT, INSERT ON challenge_events TO unboxed_member_access;
GRANT SELECT, INSERT, UPDATE ON challenge_responses TO unboxed_member_access;
GRANT SELECT, INSERT, UPDATE ON challenge_testimonials TO unboxed_member_access;

CREATE POLICY challenges_read ON challenges FOR SELECT USING (TRUE);

CREATE POLICY challenge_participants_owner_select ON challenge_participants FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_participants_owner_insert ON challenge_participants FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_participants_owner_update ON challenge_participants FOR UPDATE
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''))
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_participants_admin_select ON challenge_participants FOR SELECT USING (is_authorised_admin());

CREATE POLICY challenge_events_owner_select ON challenge_events FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_events_owner_insert ON challenge_events FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_events_admin_select ON challenge_events FOR SELECT USING (is_authorised_admin());

CREATE POLICY challenge_responses_owner_select ON challenge_responses FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_responses_owner_insert ON challenge_responses FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_responses_owner_update ON challenge_responses FOR UPDATE
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''))
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_responses_admin_select ON challenge_responses FOR SELECT USING (is_authorised_admin());

CREATE POLICY challenge_testimonials_owner_select ON challenge_testimonials FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''));
CREATE POLICY challenge_testimonials_owner_insert ON challenge_testimonials FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), '') AND status = 'submitted');
-- Members may only withdraw their own testimonial; approval is admin-only.
CREATE POLICY challenge_testimonials_owner_update ON challenge_testimonials FOR UPDATE
  USING (user_id = NULLIF(current_setting('app.current_user_id', TRUE), ''))
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', TRUE), '') AND status IN ('submitted', 'withdrawn'));
CREATE POLICY challenge_testimonials_admin_select ON challenge_testimonials FOR SELECT USING (is_authorised_admin());
CREATE POLICY challenge_testimonials_admin_update ON challenge_testimonials FOR UPDATE
  USING (is_authorised_admin()) WITH CHECK (is_authorised_admin());

-- Separate, optional consent for the Day 30 assessment answers.
ALTER TABLE member_consent_events DROP CONSTRAINT member_consent_events_consent_type_check;
ALTER TABLE member_consent_events ADD CONSTRAINT member_consent_events_consent_type_check
  CHECK (consent_type IN ('health_information', 'marketing_email', 'progress_tracking', 'challenge_assessment'));

-- 6. Local Food Network. Designed for international expansion: country code,
--    free-form region and postal code, plain latitude/longitude.
CREATE TABLE food_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
  business_name TEXT NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 120),
  categories TEXT[] NOT NULL DEFAULT '{}',
  summary TEXT CHECK (summary IS NULL OR char_length(summary) <= 300),
  about TEXT CHECK (about IS NULL OR char_length(about) <= 4000),
  address_line TEXT,
  town TEXT,
  region TEXT,
  postal_code TEXT,
  country_code TEXT NOT NULL DEFAULT 'GB' CHECK (country_code ~ '^[A-Z]{2}$'),
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  location_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone TEXT,
  email TEXT,
  website TEXT,
  social_links JSONB NOT NULL DEFAULT '{}',
  opening_hours TEXT,
  products TEXT[] NOT NULL DEFAULT '{}',
  seasonal_availability TEXT,
  -- Practice tags shown as filters. Each has a basis: 'verified' (checked by
  -- Unboxed Together or an accreditation body) or 'declared' (supplier says so).
  practices JSONB NOT NULL DEFAULT '[]',
  production_methods TEXT,
  animal_feed TEXT,
  soil_management TEXT,
  animal_welfare TEXT,
  ingredient_transparency TEXT,
  accreditations JSONB NOT NULL DEFAULT '[]',
  local_delivery BOOLEAN,
  online_ordering BOOLEAN,
  accessibility_info TEXT,
  logo_key TEXT,
  photo_keys TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished', 'suspended', 'archived')),
  application_id UUID,
  last_reviewed_at TIMESTAMPTZ,
  last_reviewed_by TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- A listing can only be public with a map location.
  CHECK (status <> 'published' OR (latitude IS NOT NULL AND longitude IS NOT NULL))
);

CREATE INDEX food_suppliers_published_idx ON food_suppliers (status, country_code) WHERE status = 'published';

-- Supplier applications and community nominations share one review queue.
CREATE TABLE supplier_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('application', 'nomination')),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN (
    'submitted', 'under_review', 'info_requested', 'approved', 'declined', 'suspended', 'archived'
  )),
  business_name TEXT NOT NULL CHECK (char_length(business_name) BETWEEN 2 AND 120),
  categories TEXT[] NOT NULL DEFAULT '{}',
  location TEXT,
  postal_code TEXT,
  country_code TEXT NOT NULL DEFAULT 'GB' CHECK (country_code ~ '^[A-Z]{2}$'),
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  website TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  photo_keys TEXT[] NOT NULL DEFAULT '{}',
  publish_permission BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_by_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES food_suppliers(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (kind <> 'application' OR contact_email IS NOT NULL)
);

CREATE INDEX supplier_applications_status_idx ON supplier_applications (status, submitted_at DESC);

ALTER TABLE food_suppliers ADD CONSTRAINT food_suppliers_application_fk
  FOREIGN KEY (application_id) REFERENCES supplier_applications(id) ON DELETE SET NULL;

-- Private, admin-only review notes and status history.
CREATE TABLE supplier_review_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID REFERENCES supplier_applications(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES food_suppliers(id) ON DELETE CASCADE,
  author_user_id TEXT NOT NULL,
  note_type TEXT NOT NULL DEFAULT 'note' CHECK (note_type IN ('note', 'status_change', 'info_request', 'contact')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (application_id IS NOT NULL OR supplier_id IS NOT NULL)
);

CREATE INDEX supplier_review_notes_application_idx ON supplier_review_notes (application_id, created_at);
CREATE INDEX supplier_review_notes_supplier_idx ON supplier_review_notes (supplier_id, created_at);

-- Editable settings, starting with the published acceptance criteria.
CREATE TABLE food_network_settings (
  key TEXT PRIMARY KEY CHECK (key ~ '^[a-z_]{2,60}$'),
  value JSONB NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO food_network_settings (key, value, updated_by) VALUES ('acceptance_criteria', '[
  "The business is an independent food producer, grower, retailer or market that sells food directly to the public.",
  "The business is legally trading and, where required, registered with its local authority as a food business.",
  "The business is willing to describe openly where its food comes from and how it is produced.",
  "Information published on the listing has been agreed with the business, and supplier-declared practices are labelled as declared.",
  "The business agrees to tell us if any listed information changes, and listings are reviewed periodically.",
  "Inclusion means the business meets these criteria. It is not a food safety certification and does not guarantee the nutritional quality of any product."
]'::jsonb, 'migration 019');

ALTER TABLE food_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_review_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_network_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON food_suppliers, supplier_applications, supplier_review_notes, food_network_settings FROM PUBLIC;
REVOKE ALL ON food_suppliers, supplier_applications, supplier_review_notes, food_network_settings FROM unboxed_member_access;

-- 7. Email kinds: a content-light notice to the team, a receipt to supplier
--    applicants, and opt-in Barcode Challenge check-in reminders.
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check
  CHECK (kind IN ('interest_confirmation', 'member_welcome', 'checkin_reminder', 'welcome_reminder', 'friend_referral', 'baseline_reminder',
    'food_network_admin_notice', 'supplier_application_received', 'challenge_reminder'));

