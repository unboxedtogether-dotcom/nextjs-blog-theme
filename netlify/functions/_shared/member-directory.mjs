import { getDatabase } from '@netlify/database';
import { SCORING_VERSION } from '../../../utils/progress-checkin.mjs';
import {
  REMINDER_GAP_DAYS, checkinSchedule, emailStatusSummary, optionalProgress, optionalStatus, referralMilestoneCounts, reminderEligibility, reminderKey, reminderTemplates, welcomeStatus,
} from '../../../utils/member-status.mjs';
import { resolveMemberType } from '../../../utils/member-types.mjs';
import { CHALLENGE_ID, effectiveStatus, ukToday } from '../../../utils/barcode-challenge/schedule.mjs';
import { deliverQueuedEmails, emailDeliveryConfigured, queueEmail, suppressedAddresses, verificationReminderEligible } from './email.mjs';
import { logAdminAccess, withMemberAccess } from './member-access.mjs';

const db = getDatabase();
const DAY = 86400000;
const emailOrNull = (value) => {
  const email = String(value || '').trim().toLowerCase();
  return email.length >= 3 && email.length <= 254 && email.includes('@') ? email : null;
};
const isoOrNull = (value) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null);

/**
 * Makes sure every Netlify Identity account has a member profile, without
 * touching anything already saved. Profiles used to be created only when an
 * account was confirmed (the Identity signup event) or first used the member
 * area, and the team area lists profiles, so accounts that never got that far
 * were invisible. Existing profiles only have their account email and
 * verification date brought up to date.
 */
export async function reconcileIdentityAccounts(accounts) {
  if (!accounts) return { available: false, created: 0, updated: 0 };
  const list = [...accounts.values()].filter((account) => typeof account.id === 'string' && account.id);
  if (!list.length) return { available: true, created: 0, updated: 0 };
  const ids = list.map((account) => account.id);
  const names = list.map((account) => String(account.userMetadata?.full_name || account.name || '').trim().slice(0, 80));
  const emails = list.map((account) => emailOrNull(account.email));
  const createdAts = list.map((account) => isoOrNull(account.createdAt));
  const confirmedAts = list.map((account) => isoOrNull(account.confirmedAt));

  const created = await db.sql`
    INSERT INTO profiles (id, display_name, created_at, membership_started_at, account_email, email_verified_at, identity_synced_at, created_via)
    SELECT u.id, u.name, COALESCE(u.created_at, NOW()), COALESCE(u.created_at, NOW()), u.email, u.confirmed_at, NOW(), 'identity_reconcile'
    FROM unnest(${ids}::text[], ${names}::text[], ${createdAts}::timestamptz[], ${emails}::text[], ${confirmedAts}::timestamptz[])
      AS u(id, name, created_at, email, confirmed_at)
    ON CONFLICT (id) DO NOTHING
    RETURNING id
  `;
  const updated = await db.sql`
    UPDATE profiles p SET account_email = COALESCE(u.email, p.account_email),
      email_verified_at = COALESCE(p.email_verified_at, u.confirmed_at), identity_synced_at = NOW()
    FROM unnest(${ids}::text[], ${emails}::text[], ${confirmedAts}::timestamptz[]) AS u(id, email, confirmed_at)
    WHERE p.id = u.id AND ((u.email IS NOT NULL AND p.account_email IS DISTINCT FROM u.email) OR (p.email_verified_at IS NULL AND u.confirmed_at IS NOT NULL))
    RETURNING p.id
  `;
  if (created.length) console.log('Member profiles reconciled from Identity', created.length);
  return { available: true, created: created.length, updated: updated.length };
}

// Owner-only email data per member: latest reminder of each type, how many
// of each were sent, and the latest email of any kind sent to them.
async function loadEmailState() {
  const kinds = Object.fromEntries(Object.entries(reminderTemplates).map(([type, template]) => [template.kind, type]));
  const latest = await db.sql`
    SELECT DISTINCT ON (user_id, kind) user_id, kind, id, status, created_at, sent_at, context->>'week' AS week
    FROM email_outbox
    WHERE user_id IS NOT NULL AND kind IN ('checkin_reminder', 'welcome_reminder', 'baseline_reminder')
    ORDER BY user_id, kind, created_at DESC
  `;
  const counts = await db.sql`
    SELECT user_id, kind, COUNT(*)::int AS n FROM email_outbox
    WHERE user_id IS NOT NULL AND kind IN ('welcome_reminder', 'baseline_reminder', 'checkin_reminder')
      AND status NOT IN ('cancelled', 'expired', 'failed', 'bounced', 'complained')
    GROUP BY user_id, kind
  `;
  const last = await db.sql`
    SELECT DISTINCT ON (user_id) user_id, kind, status, created_at, sent_at, last_error
    FROM email_outbox WHERE user_id IS NOT NULL AND kind <> 'friend_referral'
    ORDER BY user_id, created_at DESC
  `;
  const byMember = new Map();
  const entry = (id) => {
    if (!byMember.has(id)) byMember.set(id, { reminders: {}, counts: {}, last: null });
    return byMember.get(id);
  };
  for (const row of latest) entry(row.user_id).reminders[kinds[row.kind]] = { id: row.id, status: row.status, at: row.sent_at || row.created_at, week: row.week };
  for (const row of counts) entry(row.user_id).counts[kinds[row.kind]] = row.n;
  for (const row of last) entry(row.user_id).last = { kind: row.kind, status: row.status, at: row.sent_at || row.created_at, error: row.last_error };
  return byMember;
}

async function loadReferralCounts() {
  const rows = await db.sql`
    SELECT referrer_user_id, COUNT(*)::int AS total, COUNT(registered_user_id)::int AS registered
    FROM member_referrals GROUP BY referrer_user_id
  `;
  return new Map(rows.map((row) => [row.referrer_user_id, row]));
}

export const isLiveEnvironment = (context) => (context?.deploy?.context || process.env.CONTEXT) === 'production';

// Membership, payments, challenge and library facts per member, read as the
// table owner (these tables are outside the member RLS role). Only the
// current environment's Stripe records count: sandbox test subscriptions
// never appear as real paid members on the live site, and vice versa.
async function loadMemberExtras(live) {
  const [subscriptions, challenge, guide, library, orders, admins, referred] = await Promise.all([
    db.sql`
      SELECT DISTINCT ON (s.user_id) s.user_id, s.status, s.cancel_at_period_end, s.current_period_end, mp.name AS plan_name
      FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug = s.plan
      WHERE s.livemode = ${live} AND s.status NOT IN ('pending')
      ORDER BY s.user_id, (s.status IN ('active', 'trialing', 'past_due')) DESC, s.created_at DESC
    `,
    db.sql`
      SELECT user_id, status, start_date::text AS start_date, registered_at, completed_at, final_assessment_at
      FROM challenge_participants WHERE challenge_id = ${CHALLENGE_ID}
    `,
    db.sql`
      SELECT user_id, COUNT(*) FILTER (WHERE event_type = 'guide_downloaded')::int AS downloads,
        COUNT(*) FILTER (WHERE event_type = 'guide_viewed')::int AS views, MAX(created_at) AS last_at
      FROM challenge_events WHERE challenge_id = ${CHALLENGE_ID} AND event_type IN ('guide_downloaded', 'guide_viewed')
      GROUP BY user_id
    `,
    db.sql`
      SELECT user_id, ARRAY_AGG(DISTINCT product) AS products, ARRAY_AGG(DISTINCT source) AS sources
      FROM education_entitlements WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())
      GROUP BY user_id
    `,
    db.sql`SELECT user_id, COUNT(*) FILTER (WHERE paid_at IS NOT NULL)::int AS paid FROM education_orders WHERE livemode = ${live} GROUP BY user_id`,
    db.sql`SELECT user_id, role FROM member_admins WHERE user_id IS NOT NULL`,
    db.sql`SELECT registered_user_id FROM member_referrals WHERE registered_user_id IS NOT NULL`,
  ]);
  const byUser = (rows) => new Map(rows.map((row) => [row.user_id, row]));
  return {
    subscriptions: byUser(subscriptions),
    challenge: byUser(challenge),
    guide: byUser(guide),
    library: byUser(library),
    orders: byUser(orders),
    admins: new Map(admins.map((row) => [row.user_id, row.role])),
    referred: new Set(referred.map((row) => row.registered_user_id)),
  };
}

const activeSubscription = (status) => ['active', 'trialing', 'past_due'].includes(status);
export function subscriptionState(row) {
  if (!row) return 'none';
  if (row.status === 'past_due' || row.status === 'unpaid' || row.status === 'incomplete') return 'problem';
  if (activeSubscription(row.status)) return row.cancel_at_period_end ? 'cancelling' : 'active';
  return 'ended';
}

// Rows run through the restricted role as an authorised admin, so RLS still
// applies to every member record read here.
const memberSql = `
  WITH wk AS (SELECT date_trunc('week', timezone('Europe/London', NOW()))::date AS start, timezone('Europe/London', NOW())::date AS today),
  latest AS (
    SELECT DISTINCT ON (COALESCE(s.revision_of, s.id)) s.user_id, s.reporting_week_number, s.reporting_week_start, s.submitted_at,
      COALESCE(s.entry_date, timezone('Europe/London', s.submitted_at)::date) AS dated, ws.overall_score, ws.completeness
    FROM member_form_submissions s
    LEFT JOIN member_weekly_scores ws ON ws.submission_id = s.id AND ws.scoring_version = $1
    WHERE s.form_type = 'weekly_checkin' AND ($2::text IS NULL OR s.user_id = $2)
    ORDER BY COALESCE(s.revision_of, s.id), s.revision_number DESC
  ),
  consent AS (
    SELECT DISTINCT ON (user_id) user_id, action FROM member_consent_events
    WHERE consent_type = 'progress_tracking' AND ($2::text IS NULL OR user_id = $2) ORDER BY user_id, recorded_at DESC
  )
  SELECT p.id, p.display_name, p.account_email, w.answers->>'email' AS welcome_email, p.membership_status, p.created_at, p.created_via,
    p.email_verified_at, p.welcome_started_at, p.reminder_emails_paused_at, p.marketing_consent, p.membership_tier, p.is_moderator, p.avatar_updated_at,
    wk.start::text AS current_week_start, wk.today::text AS today,
    b.baseline_date::text AS baseline_date, b.reporting_week_start::text AS baseline_week_start,
    ((wk.start - b.reporting_week_start) / 7)::int AS weeks_since,
    w.completed_at AS welcome_completed_at, h.consent_given_at AS health_consent_at,
    ((h.section_2_saved_at IS NOT NULL)::int + (h.section_3_saved_at IS NOT NULL)::int + (h.section_4_saved_at IS NOT NULL)::int) AS optional_sections,
    h.section_3_saved_at AS welcome_starting_point_saved_at,
    CASE WHEN h.answers->>'baselineDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN h.answers->>'baselineDate' END AS welcome_baseline_date,
    COALESCE(c.action = 'given', FALSE) AS progress_consent,
    COALESCE(l.checkins, 0) AS checkins, COALESCE(l.past_checkins, 0) AS past_checkins,
    COALESCE(l.checked_in_this_week, FALSE) AS checked_in_this_week, COALESCE(l.checked_in_last_week, FALSE) AS checked_in_last_week,
    l.last_checkin_date, l.last_checkin_at, l.latest_score, l.previous_score,
    GREATEST((SELECT MAX(s.submitted_at) FROM member_form_submissions s WHERE s.user_id = p.id), w.updated_at, h.updated_at, p.created_at) AS last_activity_at
  FROM profiles p
  CROSS JOIN wk
  LEFT JOIN member_welcome_details w ON w.user_id = p.id
  LEFT JOIN member_health_information h ON h.user_id = p.id
  LEFT JOIN member_baselines b ON b.user_id = p.id
  LEFT JOIN consent c ON c.user_id = p.id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS checkins,
      COUNT(*) FILTER (WHERE x.reporting_week_start < wk.start)::int AS past_checkins,
      BOOL_OR(x.reporting_week_start = wk.start) AS checked_in_this_week,
      BOOL_OR(x.reporting_week_start = wk.start - 7) AS checked_in_last_week,
      MAX(x.dated)::text AS last_checkin_date,
      MAX(x.submitted_at) AS last_checkin_at,
      (ARRAY_AGG(x.overall_score ORDER BY x.reporting_week_number DESC) FILTER (WHERE x.completeness = 'complete' AND x.reporting_week_number > 0))[1] AS latest_score,
      (ARRAY_AGG(x.overall_score ORDER BY x.reporting_week_number DESC) FILTER (WHERE x.completeness = 'complete' AND x.reporting_week_number > 0))[2] AS previous_score
    FROM latest x WHERE x.user_id = p.id
  ) l ON TRUE
  WHERE $2::text IS NULL OR p.id = $2
  ORDER BY last_activity_at DESC NULLS LAST, p.display_name
`;

/**
 * Every member (or one, with memberId) with their status in plain fields.
 * Same counting rules as the member's own progress page: each check-in
 * counts once (its latest correction is the one scored), a missed week is a
 * past week since the baseline with no check-in, and the current week is
 * never counted as missed.
 *
 * Member records are read through the restricted role as the authorised
 * admin (so RLS applies); outbox and referral data, which that role cannot
 * reach, are read as the table owner before and after that transaction,
 * never inside it. `log` runs inside the transaction to audit the read.
 */
export async function loadMembers(adminId, { accounts = null, memberId = null, now = Date.now(), log = null, live = isLiveEnvironment() } = {}) {
  const [emailState, referrals, extras] = await Promise.all([loadEmailState(), loadReferralCounts(), loadMemberExtras(live)]);
  const today = ukToday(new Date(now));
  const rows = await withMemberAccess(adminId, async (query) => {
    if (log) await log(query);
    return query(memberSql, [SCORING_VERSION, memberId]);
  }, 'admin');
  const members = rows.map(({ welcome_email: welcomeEmail, weeks_since: weeksSince, past_checkins: pastCheckins, ...row }) => {
    const account = accounts?.get(row.id) || null;
    const email = emailOrNull(account?.email) || row.account_email || emailOrNull(welcomeEmail);
    // A profile made by signup confirmation or a signed-in visit proves the
    // email was verified (Identity only lets confirmed accounts log in).
    const verifiedAt = (account ? account.confirmedAt : row.email_verified_at) || null;
    const emailVerified = Boolean(verifiedAt) || (!account && row.created_via === 'app');
    const schedule = checkinSchedule({
      progressConsent: row.progress_consent,
      baselineWeekStart: row.baseline_week_start,
      currentWeekStart: row.current_week_start,
      today: row.today,
      checkedInThisWeek: row.checked_in_this_week,
      checkedInLastWeek: row.checked_in_last_week,
    });
    const mail = emailState.get(row.id) || { reminders: {}, counts: {}, last: null };
    const referral = referrals.get(row.id);
    const signedUpAt = account?.createdAt || row.created_at;
    const lastActivity = row.last_activity_at ? new Date(row.last_activity_at).getTime() : 0;
    return {
      ...row,
      email,
      email_verified: emailVerified,
      email_verified_at: verifiedAt,
      verification_reminder_eligible: verificationReminderEligible(account),
      identity_invite_pending: Boolean(account?.invitedAt && !account.confirmedAt),
      signed_up_at: signedUpAt,
      identity_missing: Boolean(accounts) && !account,
      welcome_status: welcomeStatus({ completedAt: row.welcome_completed_at, startedAt: row.welcome_started_at }),
      optional_status: optionalStatus({ consentGiven: Boolean(row.health_consent_at), sectionsSaved: row.optional_sections }),
      checkin_status: schedule.status,
      checkin_week_number: schedule.weekNumber,
      next_due: schedule.nextDue,
      checkin_opens: schedule.opensOn,
      latest_score: row.latest_score === null ? null : Number(row.latest_score),
      previous_score: row.previous_score === null ? null : Number(row.previous_score),
      missed: row.baseline_date ? Math.max(0, weeksSince - 1 - pastCheckins) : null,
      active: lastActivity >= now - 30 * DAY,
      stage: !emailVerified ? 'registered' : !row.welcome_completed_at ? 'verified' : row.last_checkin_at && new Date(row.last_checkin_at).getTime() >= now - 14 * DAY ? 'checking_in' : 'onboarded',
      reminders_paused: Boolean(row.reminder_emails_paused_at),
      reminders: mail.reminders,
      reminder_counts: mail.counts,
      last_email: mail.last,
      referrals: referral?.total || 0,
      referrals_registered: referral?.registered || 0,
      was_referred: extras.referred.has(row.id),
      optional_progress: row.welcome_completed_at ? optionalProgress(row.optional_sections) : 'not_applicable',
      member_type: resolveMemberType({ membershipTier: row.membership_tier, isModerator: row.is_moderator, adminRole: extras.admins.get(row.id) || null }),
      subscription: subscriptionSummary(extras.subscriptions.get(row.id)),
      challenge: challengeSummary(extras.challenge.get(row.id), today),
      guide: extras.guide.get(row.id) ? { downloads: extras.guide.get(row.id).downloads, views: extras.guide.get(row.id).views, last_at: extras.guide.get(row.id).last_at } : null,
      products: extras.library.get(row.id)?.products || [],
      access_sources: extras.library.get(row.id)?.sources || [],
      paid_orders: extras.orders.get(row.id)?.paid || 0,
    };
  });
  const suppressed = await suppressedAddresses(members.map((member) => member.email));
  for (const member of members) {
    member.email_suppressed = Boolean(member.email && suppressed.has(member.email));
    member.can_remind = {};
    member.remind_reasons = {};
    for (const type of Object.keys(reminderTemplates)) {
      const check = reminderEligibility(type, member, now);
      member.can_remind[type] = check.eligible;
      member.remind_reasons[type] = check.reason;
    }
    member.no_response = noResponse(member, now);
  }
  return members;
}

function subscriptionSummary(row) {
  if (!row) return { state: 'none', status: null, plan: null, period_end: null };
  return { state: subscriptionState(row), status: row.status, plan: row.plan_name, period_end: row.current_period_end, cancel_at_period_end: row.cancel_at_period_end };
}

function challengeSummary(row, today) {
  if (!row) return { status: 'none', start_date: null, registered_at: null };
  return { status: effectiveStatus(row, today), start_date: row.start_date, registered_at: row.registered_at, completed_at: row.completed_at, final_assessment_at: row.final_assessment_at };
}

// A reminder went out more than two days ago and the thing it was about is still not done.
function noResponse(member, now) {
  const waited = (reminder) => reminder && ['sent', 'delivered'].includes(reminder.status) && now - new Date(reminder.at).getTime() > 2 * DAY;
  if (waited(member.reminders.welcome) && member.welcome_status !== 'completed') return true;
  if (waited(member.reminders.baseline) && member.checkin_status === 'baseline_needed') return true;
  const checkin = member.reminders.checkin;
  return Boolean(waited(checkin) && (!member.last_checkin_at || new Date(member.last_checkin_at) < new Date(checkin.at)));
}

const within = (value, days, now) => value && new Date(value).getTime() >= now - days * DAY;

// Filters behind each dashboard card and the member table's status menu.
// "new_week" and "new_month" are rolling periods (the last 7 and 30 days,
// including today) and are labelled that way everywhere.
export const memberFilters = {
  all: () => true,
  new_week: (m, now) => within(m.signed_up_at, 7, now),
  new_month: (m, now) => within(m.signed_up_at, 30, now),
  unverified: (m) => !m.email_verified,
  verified: (m) => m.email_verified,
  // Verified members who have not finished the required welcome page yet.
  awaiting_onboarding: (m) => m.email_verified && m.welcome_status !== 'completed',
  // Kept for older links: onboarding is complete when the welcome form is.
  onboarded: (m) => m.welcome_status === 'completed',
  active: (m) => m.active,
  inactive: (m) => !m.active,
  checking_in: (m) => m.stage === 'checking_in',
  welcome_completed: (m) => m.welcome_status === 'completed',
  welcome_outstanding: (m) => m.welcome_status !== 'completed',
  welcome_not_started: (m) => m.welcome_status === 'not_started',
  welcome_in_progress: (m) => m.welcome_status === 'in_progress',
  // Optional sections only apply once the required page is done, and are never overdue.
  optional_none: (m) => m.optional_progress === 'none',
  optional_partial: (m) => m.optional_progress === 'partial',
  optional_completed: (m) => m.optional_progress === 'all',
  progress_tracking: (m) => m.progress_consent,
  has_checkins: (m) => m.checkins > 0,
  checkin_completed: (m) => m.checkin_status === 'completed',
  checkin_due: (m) => m.checkin_status === 'due' || m.checkin_status === 'due_today',
  checkin_overdue: (m) => m.checkin_status === 'overdue',
  missed_multiple: (m) => (m.missed || 0) >= 2,
  baseline_needed: (m) => m.checkin_status === 'baseline_needed',
  no_response: (m) => m.no_response,
  has_referrals: (m) => m.referrals > 0,
  was_referred: (m) => m.was_referred,
  email_problem: (m) => Boolean(m.last_email && ['failed', 'bounced', 'complained'].includes(m.last_email.status)) || m.email_suppressed,
  reminders_paused: (m) => m.reminders_paused,
  can_remind_any: (m) => Object.values(m.can_remind).some(Boolean),
  can_remind_welcome: (m) => m.can_remind.welcome,
  can_remind_checkin: (m) => m.can_remind.checkin,
  can_remind_baseline: (m) => m.can_remind.baseline,
  challenge_any: (m) => m.challenge.status !== 'none',
  guide_users: (m) => Boolean(m.guide),
  paid_subscription: (m) => ['active', 'cancelling', 'problem'].includes(m.subscription.state),
  has_purchases: (m) => m.paid_orders > 0,
};

// Extra, combinable filters for the member search panel.
const advancedFilters = {
  type: (m, value) => m.member_type === value,
  subscription: (m, value) => m.subscription.state === value,
  challenge: (m, value) => (value === 'any' ? m.challenge.status !== 'none' : m.challenge.status === value),
  guide: (m, value) => (value === 'yes' ? Boolean(m.guide) : !m.guide),
  product: (m, value) => m.products.includes(value),
  verified: (m, value) => (value === 'yes' ? m.email_verified : !m.email_verified),
  welcome: (m, value) => m.welcome_status === value,
  progress: (m, value) => (value === 'tracking' ? m.progress_consent : !m.progress_consent),
  referral: (m, value) => (value === 'referred_others' ? m.referrals > 0 : value === 'was_referred' ? m.was_referred : true),
  activity: (m, value, now) => {
    const at = m.last_activity_at ? new Date(m.last_activity_at).getTime() : 0;
    if (value === 'active_7') return at >= now - 7 * DAY;
    if (value === 'active_30') return at >= now - 30 * DAY;
    if (value === 'inactive_30') return at < now - 30 * DAY;
    if (value === 'inactive_90') return at < now - 90 * DAY;
    return true;
  },
  reminder: (m, value) => (value === 'any' ? Object.values(m.can_remind).some(Boolean) : Boolean(m.can_remind[value])),
  joined_from: (m, value) => !value || (m.signed_up_at && new Date(m.signed_up_at) >= new Date(`${value}T00:00:00Z`)),
  joined_to: (m, value) => !value || (m.signed_up_at && new Date(m.signed_up_at) < new Date(Date.parse(`${value}T00:00:00Z`) + DAY)),
};
export const advancedFilterKeys = Object.keys(advancedFilters);

const sorters = {
  joined_desc: (a, b) => new Date(b.signed_up_at) - new Date(a.signed_up_at),
  joined_asc: (a, b) => new Date(a.signed_up_at) - new Date(b.signed_up_at),
  activity_desc: (a, b) => new Date(b.last_activity_at || 0) - new Date(a.last_activity_at || 0),
  last_checkin_desc: (a, b) => (b.last_checkin_date || '').localeCompare(a.last_checkin_date || ''),
  next_due_asc: (a, b) => (a.next_due || '9999').localeCompare(b.next_due || '9999'),
  name_asc: (a, b) => (a.display_name || '').localeCompare(b.display_name || '', 'en-GB'),
};

// Search, filters, sorting and paging all run on the server over every
// member, so totals are always complete and only one page reaches the browser.
export function filterMembers(members, { q = '', filter = 'all', sort = 'joined_desc', page = 1, pageSize = 25, now = Date.now(), ...advanced } = {}) {
  const term = String(q).trim().toLowerCase().slice(0, 100);
  const test = memberFilters[filter] || memberFilters.all;
  const extra = Object.entries(advanced).filter(([key, value]) => advancedFilters[key] && value);
  const matched = members
    .filter((member) => test(member, now))
    .filter((member) => extra.every(([key, value]) => advancedFilters[key](member, value, now)))
    .filter((member) => !term || `${member.display_name || ''} ${member.email || ''} ${member.id}`.toLowerCase().includes(term))
    .sort(sorters[sort] || sorters.joined_desc);
  const size = pageSize === Infinity ? Math.max(1, matched.length) : Math.min(100, Math.max(5, Number(pageSize) || 25));
  const pages = Math.max(1, Math.ceil(matched.length / size));
  const current = Math.min(pages, Math.max(1, Number(page) || 1));
  return { total: matched.length, page: current, pages, pageSize: size, members: matched.slice((current - 1) * size, current * size) };
}

export function summariseMembers(members, accounts, now = Date.now()) {
  const count = (filter) => members.filter((member) => memberFilters[filter](member, now)).length;
  const withProfile = new Set(members.map((member) => member.id));
  return {
    members: members.length,
    newThisWeek: count('new_week'),
    newThisMonth: count('new_month'),
    unverified: count('unverified'),
    // Identity accounts not yet linked to a profile (normally 0 after reconciliation).
    awaitingConfirmation: accounts ? [...accounts.values()].filter((account) => !account.confirmedAt && !withProfile.has(account.id)).length : null,
    awaitingOnboarding: count('awaiting_onboarding'),
    onboarded: count('onboarded'),
    active: count('active'),
    checkingIn: count('checking_in'),
    welcomeCompleted: count('welcome_completed'),
    welcomeNotStarted: members.filter((member) => member.welcome_status === 'not_started').length,
    welcomeOutstanding: count('welcome_outstanding'),
    welcomeInProgress: count('welcome_in_progress'),
    // All three optional sections saved, some saved, or none (welcome form completed only).
    optionalCompleted: count('optional_completed'),
    optionalPartial: count('optional_partial'),
    optionalNone: count('optional_none'),
    withCheckins: count('has_checkins'),
    remindAny: count('can_remind_any'),
    progressTracking: count('progress_tracking'),
    baselines: members.filter((member) => member.baseline_date).length,
    baselineNeeded: count('baseline_needed'),
    checkinsCompleted: members.reduce((total, member) => total + member.checkins, 0),
    checkedInThisWeek: count('checkin_completed'),
    checkinDue: count('checkin_due'),
    checkinOverdue: count('checkin_overdue'),
    missedCheckin: members.filter((member) => member.missed > 0).length,
    missedMultiple: count('missed_multiple'),
    noResponse: count('no_response'),
    withReferrals: count('has_referrals'),
    remindersPaused: count('reminders_paused'),
    remindCheckin: count('can_remind_checkin'),
    remindWelcome: count('can_remind_welcome'),
    remindBaseline: count('can_remind_baseline'),
  };
}

// Email counts per latest status, from one query. The dashboard, the
// Emails section and System status all use this, so their figures agree.
export async function emailStatusCounts({ since = null } = {}) {
  const rows = await db.sql`
    SELECT status, COUNT(*)::int AS n FROM email_outbox
    WHERE ${since}::timestamptz IS NULL OR created_at >= ${since}::timestamptz
    GROUP BY status
  `;
  return emailStatusSummary(rows);
}

// Every referral with the facts its milestones are worked out from. Read on
// the server only; the browser receives one page at a time.
export async function referralRows({ referrerId = null } = {}) {
  return db.sql`
    SELECT r.id, r.referrer_user_id, rp.display_name AS referrer_name, r.recipient_name, r.recipient_email, r.share_referrer_name, r.source,
      r.created_at, r.shared_at, r.shared_via, r.first_opened_at, r.open_count, r.prospect_at, r.registered_at, r.registered_user_id, r.attributed_by,
      mp.display_name AS registered_name, COALESCE(mp.onboarding_completed, FALSE) AS registered_onboarded,
      e.id AS email_id, e.status AS email_status, e.created_at AS email_created_at, e.sent_at AS email_sent_at, e.last_error AS email_error
    FROM member_referrals r
    JOIN profiles rp ON rp.id = r.referrer_user_id
    LEFT JOIN profiles mp ON mp.id = r.registered_user_id
    LEFT JOIN LATERAL (
      SELECT id, status, created_at, sent_at, last_error FROM email_outbox o
      WHERE o.referral_id = r.id ORDER BY o.created_at DESC LIMIT 1
    ) e ON TRUE
    WHERE ${referrerId}::text IS NULL OR r.referrer_user_id = ${referrerId}
    ORDER BY r.created_at DESC
  `;
}

// Communication and referral figures for the dashboard, straight from the outbox and referral tables.
export async function communicationSummary(adminId) {
  const emails = await emailStatusCounts();
  const [reminders] = await db.sql`
    SELECT COUNT(*) FILTER (WHERE status IN ('sent', 'delivered', 'delayed'))::int AS reminders_sent,
      COUNT(*)::int AS reminders_total
    FROM email_outbox WHERE kind IN ('checkin_reminder', 'welcome_reminder', 'baseline_reminder')
  `;
  const rows = await referralRows();
  const milestones = referralMilestoneCounts(rows);
  const topReferrers = await db.sql`
    SELECT r.referrer_user_id AS id, p.display_name, COUNT(*)::int AS referrals, COUNT(r.registered_user_id)::int AS registered
    FROM member_referrals r JOIN profiles p ON p.id = r.referrer_user_id
    GROUP BY r.referrer_user_id, p.display_name ORDER BY registered DESC, referrals DESC LIMIT 5
  `;
  const [support] = await withMemberAccess(adminId, (query) => query("SELECT COUNT(*)::int AS n FROM member_messages WHERE topic = 'Practical support' AND status = 'new'"), 'admin');
  const [prospectSupport] = await db.sql`SELECT COUNT(*)::int AS n FROM prospect_submissions WHERE support_status = 'new'`;
  return {
    emails: {
      ...emails,
      // Older field names, kept so existing links and tests keep working.
      awaiting: emails.pending,
      failures: emails.problems,
      bounced: emails.counts.bounced,
      ...reminders,
      deliveryConfigured: emailDeliveryConfigured(),
      webhookConfigured: Boolean(process.env.RESEND_WEBHOOK_SECRET),
    },
    referrals: {
      milestones,
      created: milestones.created,
      shared: milestones.shared,
      emails_sent: milestones.email_accepted,
      emails_pending_or_failed: milestones.email_problem,
      opened: milestones.opened,
      interested: milestones.interested,
      registered: milestones.registered,
      onboarded: milestones.onboarded,
      topReferrers,
    },
    support: { members: support?.n || 0, prospects: prospectSupport?.n || 0 },
  };
}

/**
 * Who would receive a reminder, who would not and why. Always worked out on
 * the server from fresh records; nothing from the browser is trusted.
 */
export async function previewReminders(adminId, type, ids, accounts) {
  const template = reminderTemplates[type];
  if (!template) return { error: 'Choose which reminder to send.' };
  const unique = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string'))].slice(0, 200);
  if (!unique.length) return { error: 'Choose at least one member.' };
  const all = await loadMembers(adminId, { accounts });
  const chosen = all.filter((member) => unique.includes(member.id));
  const eligible = chosen.filter((member) => member.can_remind[type]);
  const excluded = chosen.filter((member) => !member.can_remind[type])
    .map((member) => ({ id: member.id, name: member.display_name || 'Member', reason: member.remind_reasons[type] }));
  const reasons = {};
  for (const item of excluded) reasons[item.reason] = (reasons[item.reason] || 0) + 1;
  return {
    template: { type, kind: template.kind, label: template.label, subject: template.subject },
    selected: unique.length,
    found: chosen.length,
    eligible: eligible.map((member) => ({ id: member.id, name: member.display_name || 'Member', email: member.email })),
    excluded,
    excludedReasons: reasons,
    eligibleMembers: eligible,
    deliveryConfigured: emailDeliveryConfigured(),
    gapDays: REMINDER_GAP_DAYS,
  };
}

// Queues and sends one reminder per eligible member, then reports what
// happened to each. Idempotency keys stop a double click (or two admins)
// sending the same reminder twice.
export async function sendReminders(adminId, type, ids, accounts) {
  const preview = await previewReminders(adminId, type, ids, accounts);
  if (preview.error) return preview;
  const results = preview.excluded.map((item) => ({ ...item, outcome: 'excluded' }));
  const queued = [];
  for (const member of preview.eligibleMembers) {
    const id = await queueEmail({
      kind: preview.template.kind,
      to: member.email,
      userId: member.id,
      payload: { firstName: (member.display_name || '').split(' ')[0] },
      requestedBy: adminId,
      idempotencyKey: reminderKey(type, member),
      context: type === 'checkin' ? { week: member.current_week_start } : {},
    });
    if (id) queued.push({ id, member });
    else results.push({ id: member.id, name: member.display_name || 'Member', outcome: 'excluded', reason: 'Same reminder already queued' });
  }
  const delivery = queued.length ? await deliverQueuedEmails({ ids: queued.map((item) => item.id) }) : { sent: 0, failed: 0, configured: emailDeliveryConfigured(), results: [] };
  const outcomes = new Map(delivery.results.map((item) => [item.id, item]));
  for (const item of queued) {
    const outcome = outcomes.get(item.id);
    results.push({ id: item.member.id, name: item.member.display_name || 'Member', emailId: item.id, outcome: outcome?.status || 'queued', reason: outcome?.error || null });
  }
  await withMemberAccess(adminId, async (query) => {
    for (const item of queued) await logAdminAccess(query, adminId, item.member.id, 'send_reminder', 'email', item.id, type);
  }, 'admin');
  return {
    template: preview.template,
    selected: preview.selected,
    queued: queued.length,
    sent: delivery.sent,
    failed: delivery.failed,
    skipped: preview.selected - queued.length,
    emailDelivery: delivery.configured,
    results,
  };
}

// Everything the team needs on one member, without questionnaire answers.
// Answers stay behind the separate, logged "view form" requests. `extra`
// runs inside the restricted transaction for further reads (and logging).
export async function loadMemberRecord(adminId, memberId, account, extra = async () => ({}), { live = isLiveEnvironment() } = {}) {
  const accounts = account ? new Map([[memberId, account]]) : null;
  const emails = await db.sql`
    SELECT id, kind, status, template_version, requested_by, created_at, last_attempt_at, sent_at, delivered_at, failed_at, last_error, attempts, retry_count,
      provider_message_id IS NOT NULL AS has_provider_id
    FROM email_outbox WHERE user_id = ${memberId} AND kind <> 'friend_referral' ORDER BY created_at DESC LIMIT 100
  `;
  const [referredBy] = await db.sql`
    SELECT r.id, r.referrer_user_id, p.display_name AS referrer_name, r.attributed_by, r.registered_at
    FROM member_referrals r JOIN profiles p ON p.id = r.referrer_user_id WHERE r.registered_user_id = ${memberId}
  `;
  const [member] = await loadMembers(adminId, { accounts, memberId, live });
  if (!member) return null;
  const restricted = await withMemberAccess(adminId, async (query) => {
    const submissions = await query(`
      SELECT s.id, COALESCE(s.revision_of, s.id) AS root_id, s.form_type, s.form_version, s.reporting_week_number,
        s.reporting_week_start::text AS week_start, s.entry_date::text AS entry_date, s.status, s.revision_number, s.source, s.submitted_at,
        w.overall_score, w.completeness, w.scoring_version
      FROM member_form_submissions s
      LEFT JOIN member_weekly_scores w ON w.submission_id = s.id AND w.scoring_version = $2
      WHERE s.user_id = $1 ORDER BY s.submitted_at DESC
    `, [memberId, SCORING_VERSION]);
    const consent = await query(`
      SELECT DISTINCT ON (consent_type) consent_type, action, recorded_at FROM member_consent_events
      WHERE user_id = $1 ORDER BY consent_type, recorded_at DESC
    `, [memberId]);
    const [health] = await query('SELECT section_2_saved_at, section_3_saved_at, section_4_saved_at, consent_given_at FROM member_health_information WHERE user_id = $1', [memberId]);
    return { submissions, consent, health, ...(await extra(query)) };
  }, 'admin');
  const { submissions, consent, health, ...rest } = restricted;
  return {
    member,
    submissions: submissions.map((item) => ({ ...item, overall_score: item.overall_score === null ? null : Number(item.overall_score) })),
    consent: Object.fromEntries(consent.map((item) => [item.consent_type, { action: item.action, at: item.recorded_at }])),
    optionalSections: health ? { 2: health.section_2_saved_at, 3: health.section_3_saved_at, 4: health.section_4_saved_at, consentGivenAt: health.consent_given_at } : null,
    emails,
    referredBy: referredBy || null,
    ...rest,
  };
}
