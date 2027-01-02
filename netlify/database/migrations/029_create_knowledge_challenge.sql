-- The Knowledge Challenge. Additive only: new tables, nothing existing changes.
--
-- Question bank tables hold the private sheet contents. They have Row Level
-- Security switched on and no policy or grant for the restricted application
-- role, so only trusted server code running as the table owner can read them.
-- Everything belonging to a player is read and written as the restricted role,
-- limited to the one player the server has resolved for the request.

CREATE TABLE kc_settings (
  key TEXT PRIMARY KEY CHECK (key IN ('sheet_id', 'sheet_tab')),
  value TEXT NOT NULL CHECK (char_length(value) <= 200),
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- `sheet` is the real bank (live Google read or an imported copy of the same
-- tab). `demo` is the fictional bank. They never mix.
CREATE TABLE kc_sync_state (
  bank TEXT PRIMARY KEY CHECK (bank IN ('sheet', 'demo')),
  mode TEXT CHECK (mode IN ('google', 'csv', 'fictional')),
  fingerprint TEXT,
  last_success_at TIMESTAMPTZ,
  last_attempt_at TIMESTAMPTZ,
  last_error TEXT,
  report JSONB NOT NULL DEFAULT '{}'::jsonb,
  lease_until TIMESTAMPTZ
);
INSERT INTO kc_sync_state (bank) VALUES ('sheet'), ('demo');

-- Every distinct wording of a question. Rounds point at a version, so a later
-- edit can never change a round that has already started.
CREATE TABLE kc_question_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank TEXT NOT NULL CHECK (bank IN ('sheet', 'demo')),
  question_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 10),
  category TEXT NOT NULL,
  content JSONB NOT NULL,
  answer_key TEXT NOT NULL CHECK (answer_key IN ('A', 'B', 'C', 'D')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bank, question_id, content_hash)
);

-- The current state of each sheet row.
CREATE TABLE kc_questions (
  bank TEXT NOT NULL CHECK (bank IN ('sheet', 'demo')),
  question_id TEXT NOT NULL,
  version_id UUID REFERENCES kc_question_versions(id),
  row_number INTEGER NOT NULL,
  level INTEGER,
  category TEXT,
  batch_id TEXT,
  present BOOLEAN NOT NULL DEFAULT TRUE,
  valid BOOLEAN NOT NULL DEFAULT FALSE,
  all_approved BOOLEAN NOT NULL DEFAULT FALSE,
  decisions JSONB NOT NULL DEFAULT '{}'::jsonb,
  seen_hash TEXT,
  approved_hash TEXT,
  needs_review BOOLEAN NOT NULL DEFAULT FALSE,
  eligible BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bank, question_id),
  CHECK (NOT eligible OR (present AND valid AND all_approved AND NOT needs_review AND version_id IS NOT NULL))
);
CREATE INDEX kc_questions_eligible_idx ON kc_questions (bank, level, category) WHERE eligible;

-- Who confirmed a revised question after checking the decisions again.
CREATE TABLE kc_review_confirmations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  confirmed_by TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A player is either a signed-in account or an anonymous browser session
-- (only a hash of its random token is stored). `bank` keeps fictional demo,
-- draft testing and approved play completely apart.
CREATE TABLE kc_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank TEXT NOT NULL CHECK (bank IN ('demo', 'draft', 'approved')),
  persona TEXT NOT NULL CHECK (persona IN ('visitor', 'member')),
  user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
  token_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((user_id IS NULL) <> (token_hash IS NULL)),
  UNIQUE (user_id, bank, persona),
  UNIQUE (token_hash, bank, persona)
);

CREATE TABLE kc_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES kc_players(id) ON DELETE CASCADE,
  request_id UUID NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('level', 'daily', 'friend', 'practice', 'draft')),
  level INTEGER CHECK (level BETWEEN 1 AND 10),
  batch_id TEXT,
  daily_date DATE,
  total INTEGER NOT NULL CHECK (total BETWEEN 1 AND 50),
  pass_mark INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'interrupted')),
  score INTEGER,
  passed BOOLEAN,
  first_pass BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  CHECK ((mode = 'daily') = (daily_date IS NOT NULL)),
  CHECK (mode IN ('level', 'draft') OR passed IS NULL),
  UNIQUE (player_id, request_id)
);

CREATE TABLE kc_friend_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  player_id UUID NOT NULL REFERENCES kc_players(id) ON DELETE CASCADE,
  bank TEXT NOT NULL CHECK (bank IN ('demo', 'approved')),
  level INTEGER,
  version_ids UUID[] NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE kc_attempts ADD COLUMN friend_link_id UUID REFERENCES kc_friend_links(id) ON DELETE SET NULL;

-- One open round of each kind, one daily round per UK day, one go per link.
CREATE UNIQUE INDEX kc_attempts_active_idx ON kc_attempts (player_id, mode, COALESCE(level, 0)) WHERE status = 'active' AND mode IN ('level', 'practice', 'draft');
CREATE UNIQUE INDEX kc_attempts_daily_idx ON kc_attempts (player_id, daily_date) WHERE mode = 'daily';
CREATE UNIQUE INDEX kc_attempts_friend_idx ON kc_attempts (player_id, friend_link_id) WHERE friend_link_id IS NOT NULL;
CREATE INDEX kc_attempts_player_idx ON kc_attempts (player_id, started_at DESC);

CREATE TABLE kc_attempt_items (
  attempt_id UUID NOT NULL REFERENCES kc_attempts(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 1),
  version_id UUID NOT NULL REFERENCES kc_question_versions(id),
  question_id TEXT NOT NULL,
  category TEXT NOT NULL,
  choice TEXT CHECK (choice IN ('A', 'B', 'C', 'D')),
  correct BOOLEAN,
  answered_at TIMESTAMPTZ,
  PRIMARY KEY (attempt_id, position),
  UNIQUE (attempt_id, question_id),
  CHECK ((choice IS NULL) = (correct IS NULL) AND (choice IS NULL) = (answered_at IS NULL))
);

-- The same five questions for everyone on one UK calendar day.
CREATE TABLE kc_daily_sets (
  bank TEXT NOT NULL CHECK (bank IN ('demo', 'approved')),
  day DATE NOT NULL,
  version_ids UUID[] NOT NULL,
  question_ids TEXT[] NOT NULL,
  PRIMARY KEY (bank, day)
);

CREATE TABLE kc_progress (
  player_id UUID NOT NULL REFERENCES kc_players(id) ON DELETE CASCADE,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 10),
  passed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  best_score INTEGER NOT NULL,
  PRIMARY KEY (player_id, level)
);

CREATE TABLE kc_certificates (
  player_id UUID PRIMARY KEY REFERENCES kc_players(id) ON DELETE CASCADE,
  number TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  completed_at TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sample BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK (sample = (number LIKE 'DEMO-%'))
);

DO $$
DECLARE name TEXT;
BEGIN
  FOREACH name IN ARRAY ARRAY['kc_settings', 'kc_sync_state', 'kc_question_versions', 'kc_questions', 'kc_review_confirmations', 'kc_players',
    'kc_attempts', 'kc_attempt_items', 'kc_friend_links', 'kc_daily_sets', 'kc_progress', 'kc_certificates'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', name);
  END LOOP;
END $$;

-- The player the server resolved from the verified session for this request.
CREATE FUNCTION kc_current_player() RETURNS UUID LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('app.kc_player_id', TRUE), '')::uuid $$;
REVOKE ALL ON FUNCTION kc_current_player() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kc_current_player() TO unboxed_member_access;

CREATE POLICY kc_players_own ON kc_players FOR SELECT USING (id = kc_current_player());
CREATE POLICY kc_attempts_own ON kc_attempts USING (player_id = kc_current_player()) WITH CHECK (player_id = kc_current_player());
CREATE POLICY kc_items_own ON kc_attempt_items USING (EXISTS (SELECT 1 FROM kc_attempts a WHERE a.id = attempt_id AND a.player_id = kc_current_player()))
  WITH CHECK (EXISTS (SELECT 1 FROM kc_attempts a WHERE a.id = attempt_id AND a.player_id = kc_current_player()));
CREATE POLICY kc_links_own ON kc_friend_links USING (player_id = kc_current_player()) WITH CHECK (player_id = kc_current_player());
CREATE POLICY kc_progress_own ON kc_progress USING (player_id = kc_current_player()) WITH CHECK (player_id = kc_current_player());
CREATE POLICY kc_certificates_own ON kc_certificates USING (player_id = kc_current_player()) WITH CHECK (player_id = kc_current_player());

GRANT SELECT ON kc_players TO unboxed_member_access;
GRANT SELECT, INSERT, UPDATE ON kc_attempts, kc_attempt_items, kc_progress TO unboxed_member_access;
GRANT SELECT, INSERT ON kc_friend_links, kc_certificates TO unboxed_member_access;
