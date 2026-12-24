-- Privacy foundations for My Health Journey. Additive only: no member record,
-- answer, score or consent entry is changed or removed, and the previous
-- release keeps working with these changes in place.

-- 1. A separate consent for the optional Barcode Challenge "Why are you taking
--    part?" answers, which can describe sleep, mood, digestion or energy.
ALTER TABLE member_consent_events DROP CONSTRAINT member_consent_events_consent_type_check;
ALTER TABLE member_consent_events ADD CONSTRAINT member_consent_events_consent_type_check
  CHECK (consent_type IN ('health_information', 'marketing_email', 'progress_tracking', 'challenge_assessment', 'challenge_intentions'));

-- 2. Admin entries an owner must check before they can be used. An entry on
--    hold cannot be claimed by a new account. The entry itself is kept.
ALTER TABLE member_admins ADD COLUMN owner_confirmation_required BOOLEAN NOT NULL DEFAULT FALSE;

-- Possibly a mistyped copy of unboxedtogether@gmail.com. Only the site owner
-- can say, so it is put on hold here rather than deleted.
UPDATE member_admins SET owner_confirmation_required = TRUE WHERE email = 'unboxestogether@gmail.com';
