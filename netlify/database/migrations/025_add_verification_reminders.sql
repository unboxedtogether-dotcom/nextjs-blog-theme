ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_kind_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_kind_check
  CHECK (kind IN ('interest_confirmation', 'member_welcome', 'checkin_reminder', 'welcome_reminder', 'friend_referral', 'baseline_reminder',
    'food_network_admin_notice', 'supplier_application_received', 'challenge_reminder', 'education_purchase', 'education_refund', 'verification_reminder'));
