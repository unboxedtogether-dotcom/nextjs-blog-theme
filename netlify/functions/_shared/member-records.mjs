import { getDatabase } from '@netlify/database';
import { SCORING_VERSION } from '../../../utils/progress-checkin.mjs';
import { isUuid } from './progress-store.mjs';
import { exportKnowledge } from './knowledge/export.mjs';

const db = getDatabase();

// Read-only views of a member's permanent form history. Every query filters
// by the member id AND runs under RLS, so changing an id in a URL can never
// return another member's record.

export async function loadSubmissionList(query, userId) {
  const submissions = await query(`
    SELECT s.id, COALESCE(s.revision_of, s.id) AS root_id, s.form_type, s.form_version, s.reporting_week_number,
      s.reporting_week_start::text AS week_start, s.entry_date::text AS entry_date, s.status, s.revision_number, s.revision_reason, s.source, s.submitted_at,
      w.overall_score, w.completeness
    FROM member_form_submissions s
    LEFT JOIN member_weekly_scores w ON w.submission_id = s.id AND w.scoring_version = $2
    WHERE s.user_id = $1
    ORDER BY s.submitted_at DESC
  `, [userId, SCORING_VERSION]);
  const messages = await query('SELECT id, topic, status, created_at FROM member_messages WHERE user_id = $1 ORDER BY created_at DESC', [userId]);
  return {
    submissions: submissions.map((row) => ({ ...row, overall_score: row.overall_score === null ? null : Number(row.overall_score) })),
    messages,
  };
}

// One record plus every other version of the same form (original and revisions).
export async function loadSubmissionDetail(query, userId, id) {
  if (!isUuid(id)) return null;
  const [target] = await query('SELECT COALESCE(revision_of, id) AS root_id FROM member_form_submissions WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!target) return null;
  const versions = await query(`
    SELECT s.id, s.form_type, s.form_version, s.reporting_week_number, s.reporting_week_start::text AS week_start, s.entry_date::text AS entry_date, s.answers,
      s.status, s.revision_number, s.revision_reason, s.source, s.submitted_at,
      w.id AS score_id, w.overall_score, w.completeness, w.scoring_version
    FROM member_form_submissions s
    LEFT JOIN member_weekly_scores w ON w.submission_id = s.id AND w.scoring_version = $3
    WHERE s.user_id = $2 AND (s.id = $1 OR s.revision_of = $1)
    ORDER BY s.revision_number
  `, [target.root_id, userId, SCORING_VERSION]);
  const scoreIds = versions.map((row) => row.score_id).filter(Boolean);
  const categories = scoreIds.length
    ? await query('SELECT weekly_score_id, category, score, status FROM member_score_categories WHERE user_id = $1 AND weekly_score_id = ANY($2::uuid[])', [userId, scoreIds])
    : [];
  return {
    selectedId: id,
    versions: versions.map((row) => ({
      ...row,
      overall_score: row.overall_score === null ? null : Number(row.overall_score),
      categories: Object.fromEntries(categories.filter((item) => item.weekly_score_id === row.score_id)
        .map((item) => [item.category, { score: item.score === null ? null : Number(item.score), status: item.status }])),
    })),
  };
}

// Full personal data export (UK GDPR right of access and portability).
export async function loadMemberExport(query, userId) {
  const [profile] = await query(`
    SELECT display_name, bio, membership_tier, is_moderator, membership_status, membership_started_at, marketing_consent,
      marketing_consented_at, marketing_withdrawn_at, reminder_emails_paused_at, account_email, email_verified_at,
      onboarding_completed, welcome_started_at, avatar_updated_at, created_at, updated_at
    FROM profiles WHERE id = $1
  `, [userId]);
  const [welcome] = await query('SELECT answers, adult_confirmed_at, completed_at, updated_at FROM member_welcome_details WHERE user_id = $1', [userId]);
  const [health] = await query('SELECT consent_name, consent_given_at, answers, updated_at FROM member_health_information WHERE user_id = $1', [userId]);
  const consentHistory = await query('SELECT consent_type, action, recorded_name, notice_version, recorded_at FROM member_consent_events WHERE user_id = $1 ORDER BY recorded_at', [userId]);
  const submissions = await query(`
    SELECT id, revision_of, form_type, form_version, reporting_week_number, reporting_week_start::text AS reporting_week_start,
      entry_date::text AS entry_date, answers, status, revision_number, revision_reason, source, submitted_at
    FROM member_form_submissions WHERE user_id = $1 ORDER BY submitted_at
  `, [userId]);
  const scores = await query(`
    SELECT w.submission_id, w.reporting_week_number, w.scoring_version, w.overall_score, w.completeness, w.calculated_at,
      COALESCE(jsonb_object_agg(c.category, jsonb_build_object('score', c.score, 'status', c.status)) FILTER (WHERE c.id IS NOT NULL), '{}') AS categories
    FROM member_weekly_scores w LEFT JOIN member_score_categories c ON c.weekly_score_id = w.id
    WHERE w.user_id = $1 GROUP BY w.id ORDER BY w.reporting_week_number
  `, [userId]);
  const notes = await query('SELECT submission_id, body, created_at FROM member_progress_notes WHERE user_id = $1 ORDER BY created_at', [userId]);
  const messages = await query('SELECT topic, message, reply_email, created_at FROM member_messages WHERE user_id = $1 ORDER BY created_at', [userId]);
  const [baseline] = await query('SELECT submission_id, baseline_date::text AS baseline_date, reporting_week_start::text AS reporting_week_start, created_at FROM member_baselines WHERE user_id = $1', [userId]);
  const drafts = await query('SELECT form_type, reporting_week_start::text AS reporting_week_start, answers, updated_at FROM member_form_drafts WHERE user_id = $1 ORDER BY form_type', [userId]);
  const recordEvents = await query('SELECT action, form_type, resource_id, actor_role, created_at FROM member_record_events WHERE user_id = $1 ORDER BY created_at', [userId]);
  const barcodeChallenge = {
    participation: await query(`
      SELECT challenge_id, status, registered_at, first_guide_download_at, start_date::text AS start_date, expected_completion_date::text AS expected_completion_date,
        completed_at, withdrawn_at, final_assessment_at, reminders_opt_in, source, updated_at
      FROM challenge_participants WHERE user_id = $1 ORDER BY registered_at
    `, [userId]),
    answers: await query('SELECT challenge_id, response_type, form_version, answers, submitted_at, updated_at FROM challenge_responses WHERE user_id = $1 ORDER BY submitted_at', [userId]),
    sharedExperiences: await query('SELECT challenge_id, body, display_name, publish_consent, publish_consent_at, status, reviewed_at, created_at FROM challenge_testimonials WHERE user_id = $1 ORDER BY created_at', [userId]),
    activity: await query('SELECT challenge_id, event_type, guide_version, created_at FROM challenge_events WHERE user_id = $1 ORDER BY created_at', [userId]),
  };
  return {
    exportedAt: new Date().toISOString(), profile, welcome: welcome || null, healthInformation: health || null, consentHistory, submissions, scores, notes, messages,
    baseline: baseline || null, drafts, recordEvents, barcodeChallenge,
  };
}

// Said in the file itself, so a member knows what to ask for separately.
export const exportNotIncluded = [
  'Your profile picture, which you can save from My Account.',
  'Guides and other files in My Library, which you can open there.',
  'Private notes written by the team and the log of staff access to your records. Email support@unboxedtogether.com to ask about these.',
  'Card details, which are held by Stripe and never stored by Unboxed Together.',
];

// The rest of the member's account. These tables are closed to the restricted
// member role, so they are read as the table owner; every query is limited to
// the id from the verified session.
export async function loadAccountExport(userId) {
  const [referrals, bookReviews, supplierSuggestions, interestRecords, emails, orders, libraryAccess, readingProgress, readingNotes, subscriptions, invoices, legacyBaselines, legacyCheckins, knowledgeChallenge] = await Promise.all([
    db.sql`SELECT recipient_name, recipient_email, share_referrer_name, shared_at, shared_via, first_opened_at, registered_at, created_at FROM member_referrals WHERE referrer_user_id = ${userId} ORDER BY created_at`,
    db.sql`SELECT display_name, email, rating, headline, body, purchase_location, publication_consent, consent_given_at, status, created_at, published_at FROM book_reviews WHERE member_user_id = ${userId} ORDER BY created_at`,
    db.sql`SELECT kind, status, business_name, categories, location, postal_code, contact_name, contact_email, contact_phone, website, details, publish_permission, submitted_at FROM supplier_applications WHERE submitted_by_user_id = ${userId} ORDER BY submitted_at`,
    db.sql`
      SELECT s.first_name, s.email, s.topics, s.project_interests, s.involvement, s.support_interests, s.questionnaire_version, s.submitted_at,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('type', c.permission_type, 'granted', c.granted, 'version', c.consent_text_version, 'recorded_at', c.recorded_at, 'withdrawn_at', c.withdrawn_at) ORDER BY c.recorded_at)
          FROM prospect_contact_permissions c WHERE c.prospect_id = s.id), '[]'::jsonb) AS permissions
      FROM prospect_submissions s WHERE s.linked_member_user_id = ${userId} ORDER BY s.submitted_at`,
    db.sql`SELECT kind, to_email, status, created_at, sent_at, delivered_at FROM email_outbox WHERE user_id = ${userId} ORDER BY created_at`,
    db.sql`
      SELECT o.id, o.state, i.title, i.amount, i.currency, o.discount, o.refunded, o.receipt_url, o.immediate_access_consented_at, o.cancellation_acknowledged_at, o.paid_at, o.created_at
      FROM education_orders o LEFT JOIN education_order_items i ON i.order_id = o.id WHERE o.user_id = ${userId} ORDER BY o.created_at`,
    db.sql`
      SELECT e.product, l.reference AS licence_reference, e.source, e.includes_updates, e.granted_at, e.expires_at, e.revoked_at
      FROM education_entitlements e JOIN education_licences l ON l.user_id = e.user_id AND l.product = e.product WHERE e.user_id = ${userId} ORDER BY e.granted_at`,
    db.sql`SELECT v.product, v.edition, s.page, s.furthest, s.updated_at FROM education_reader_state s JOIN education_versions v ON v.id = s.version_id WHERE s.user_id = ${userId} ORDER BY s.updated_at`,
    db.sql`SELECT v.product, v.edition, m.page, m.bookmarked, m.note FROM education_reader_marks m JOIN education_versions v ON v.id = m.version_id WHERE m.user_id = ${userId} ORDER BY v.product, m.page`,
    db.sql`SELECT id, plan, status, cancel_at_period_end, current_period_end, started_at, canceled_at, ended_at, created_at FROM membership_subscriptions WHERE user_id = ${userId} ORDER BY created_at`,
    db.sql`SELECT number, status, amount_paid, amount_refunded, currency, hosted_invoice_url, period_start, period_end, paid_at FROM membership_invoices WHERE user_id = ${userId} ORDER BY created_at`,
    db.sql`SELECT improvement_goals, general_wellbeing_score, energy_score, focus_score, sleep_score, digestion_score, ingredient_list_exposure, barriers, desired_features, submitted_at, updated_at FROM legacy_member_baselines WHERE user_id = ${userId}`,
    db.sql`SELECT general_wellbeing_score, energy_score, focus_score, sleep_score, digestion_score, created_at FROM legacy_member_progress_checkins WHERE user_id = ${userId} ORDER BY created_at`,
    exportKnowledge(userId),
  ]);
  return {
    referrals, bookReviews, supplierSuggestions, interestRecords, emails,
    purchases: { orders, libraryAccess, readingProgress, readingNotes },
    membershipBilling: { subscriptions, invoices },
    earlierRecords: { baselines: legacyBaselines, checkIns: legacyCheckins },
    knowledgeChallenge,
    notIncluded: exportNotIncluded,
  };
}
