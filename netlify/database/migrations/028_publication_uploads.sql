CREATE TABLE education_pdf_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL,
  environment text NOT NULL,
  product text NOT NULL REFERENCES education_products ON DELETE CASCADE,
  edition text NOT NULL,
  changes text NOT NULL DEFAULT '',
  size integer NOT NULL CHECK (size BETWEEN 1 AND 52428800),
  next_part integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '2 hours',
  completed boolean NOT NULL DEFAULT false,
  UNIQUE (actor, environment)
);

ALTER TABLE education_versions ADD COLUMN original_size integer;
