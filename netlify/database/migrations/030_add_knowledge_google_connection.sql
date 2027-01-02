-- The Knowledge Challenge: the read-only Google connection. Additive only.
--
-- `secret` is the Google refresh token, encrypted by the server with a key that
-- is never in the database. Like the question bank, both tables have Row Level
-- Security on with no policy or grant, so only trusted server code can read them.

CREATE TABLE kc_google_connection (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  secret TEXT NOT NULL CHECK (secret LIKE 'v1.%' AND char_length(secret) <= 4000),
  connected_by TEXT NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  renewed_at TIMESTAMPTZ,
  -- Set only when Google says it will end the access on a fixed date.
  expires_at TIMESTAMPTZ,
  needs_reconnect BOOLEAN NOT NULL DEFAULT FALSE
);

-- One row for each sign-in that has been started. It can be used once.
CREATE TABLE kc_google_sign_ins (
  state_hash TEXT PRIMARY KEY CHECK (char_length(state_hash) = 64),
  challenge TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE kc_google_connection ENABLE ROW LEVEL SECURITY;
ALTER TABLE kc_google_sign_ins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kc_google_connection, kc_google_sign_ins FROM PUBLIC;
