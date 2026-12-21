import { getDatabase } from '@netlify/database';
import { verifyRequestOrigin } from '@netlify/identity';
import { logAdminAccess, withMemberAccess } from './_shared/member-access.mjs';
import { requireAdmin } from './_shared/admin-guard.mjs';
import { avatarStore } from './_shared/avatar-store.mjs';
import { loadIdentityAccount, loadIdentityAccounts } from './_shared/identity-accounts.mjs';
import {
  advancedFilterKeys, communicationSummary, filterMembers, isLiveEnvironment, loadMemberRecord, loadMembers, memberFilters, previewReminders,
  reconcileIdentityAccounts, referralRows, sendReminders, summariseMembers,
} from './_shared/member-directory.mjs';
import { referralMilestones } from '../../utils/member-status.mjs';
import { CHALLENGE_ID } from '../../utils/barcode-challenge/schedule.mjs';
import { loadProgressState } from './_shared/progress-store.mjs';
import { deliverQueuedEmails, emailAddressSuppressed, emailDeliveryConfigured, queueEmail, verificationReminderEligible } from './_shared/email.mjs';
import { buildTimeline } from '../../utils/progress-timeline.mjs';
import { SCORING_VERSION } from '../../utils/progress-checkin.mjs';

const db = getDatabase();
const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const json = (body, status = 200) => Response.json(body, { status, headers: noStore });

async function sendVerificationReminder(adminId, memberId, live) {
  if (!live) return json({ error: 'Verification reminders are disabled outside the live site.' }, 403);
  if (!emailDeliveryConfigured()) return json({ error: 'Reminder email delivery is not configured.' }, 503);
  if (typeof memberId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(memberId)) {
    return json({ error: 'Choose a valid member account.' }, 422);
  }
  const account = await loadIdentityAccount(memberId);
  if (!account) return json({ error: 'The account could not be checked in Identity. No reminder was queued.' }, 422);
  if (!verificationReminderEligible(account)) return json({ error: 'This account does not need a signup verification reminder.' }, 422);
  if (await emailAddressSuppressed(account.email)) return json({ error: 'This address is suppressed. No reminder was queued.' }, 422);

  const day = new Date().toISOString().slice(0, 10);
  const emailId = await queueEmail({
    kind: 'verification_reminder', to: account.email, userId: account.id, requestedBy: adminId,
    idempotencyKey: `verification-reminder:${account.id}:${day}`,
  });
  if (!emailId) return json({ error: 'A verification reminder has already been queued for this account today.' }, 409);

  await withMemberAccess(adminId, (query) => logAdminAccess(query, adminId, account.id, 'send_reminder', 'email', emailId, 'verification'), 'admin');
  const delivery = await deliverQueuedEmails({ ids: [emailId], live });
  return json({ status: delivery.results[0]?.status || 'queued' });
}

// Weekly history without any answers: week, date, status and the score
// stored under the scoring version it was calculated with.
async function progressHistory(query, memberId) {
  const state = await loadProgressState(query, memberId);
  const timeline = buildTimeline(state.entries, state.currentWeek.number);
  return {
    consent: state.consent,
    state: state.state,
    baseline: state.baseline,
    currentWeek: state.currentWeek,
    summary: timeline.summary,
    scoringVersion: SCORING_VERSION,
    weeks: timeline.weeks.map((week) => ({
      weekNumber: week.weekNumber,
      weekStart: week.weekStart || null,
      entryDate: week.entryDate || null,
      submittedAt: week.submittedAt || null,
      status: week.status,
      overall: week.overall ?? null,
      scoringVersion: week.scoringVersion || null,
      change: week.change ?? null,
    })),
  };
}

// Chronological, content-free history for one member. No answers, scores or notes.
function memberTimeline(record, referrals, commerce = {}) {
  const { member, submissions, emails, referredBy } = record;
  const events = [];
  const add = (at, type, label, extra = {}) => { if (at) events.push({ at, type, label, ...extra }); };
  add(member.signed_up_at, 'registered', 'Member registered');
  add(member.email_verified_at, 'verified', 'Email verified');
  if (referredBy) add(referredBy.registered_at, 'referred', `Joined through ${referredBy.referrer_name || 'a member'}’s invitation`);
  for (const item of submissions) {
    if (item.revision_number > 0) continue;
    if (item.form_type === 'welcome_details') add(item.submitted_at, 'form', 'Welcome form completed');
    else if (item.form_type.startsWith('welcome_')) add(item.submitted_at, 'form', 'Optional welcome section saved');
    else if (item.form_type === 'baseline_wellbeing') add(item.submitted_at, 'checkin', 'Baseline completed');
    else if (item.form_type === 'weekly_checkin') add(item.submitted_at, 'checkin', `Weekly check-in completed (Week ${item.reporting_week_number})`);
  }
  const names = { welcome_reminder: 'Welcome form reminder', checkin_reminder: 'Check-in reminder', baseline_reminder: 'Onboarding reminder', member_welcome: 'Welcome email' };
  for (const email of emails) {
    const name = names[email.kind] || 'Email';
    add(email.created_at, 'email', `${name} requested`, { emailId: email.id });
    add(email.sent_at, 'email', `${name} accepted by provider`, { emailId: email.id });
    add(email.delivered_at, 'email', `${name} delivered`, { emailId: email.id });
    if (['failed', 'bounced', 'complained'].includes(email.status)) add(email.failed_at || email.last_attempt_at || email.created_at, 'email_failure', `${name} ${email.status}`, { emailId: email.id });
  }
  for (const referral of referrals) {
    add(referral.created_at, 'referral', 'Referral created');
    add(referral.shared_at, 'referral', 'Referral link shared');
    add(referral.email_sent_at, 'referral', 'Referral invitation email accepted by provider');
    if (['failed', 'bounced', 'complained'].includes(referral.email_status)) add(referral.email_created_at, 'email_failure', `Referral invitation email ${referral.email_status}`);
    add(referral.registered_at, 'referral', `Referred friend registered${referral.registered_name ? ` (${referral.registered_name})` : ''}`);
  }
  const challengeNames = {
    enrolled: 'Registered for the Barcode Challenge', rejoined: 'Rejoined the Barcode Challenge', start_date_set: 'Chose a challenge start date',
    start_date_changed: 'Changed the challenge start date', final_assessment_submitted: 'Submitted the final challenge assessment',
    completed: 'Completed the Barcode Challenge', withdrawn: 'Withdrew from the Barcode Challenge', certificate_downloaded: 'Downloaded the challenge certificate',
  };
  for (const event of commerce.challengeEvents || []) if (challengeNames[event.event_type]) add(event.created_at, 'challenge', challengeNames[event.event_type]);
  for (const order of commerce.orders || []) {
    add(order.paid_at, 'purchase', `Purchased ${order.title}`);
    if (order.state === 'refunded' || order.state === 'partially_refunded') add(order.updated_at, 'purchase', `Refund recorded for ${order.title}`);
  }
  for (const item of commerce.subscriptions || []) {
    add(item.started_at, 'subscription', `${item.plan_name} subscription started`);
    add(item.canceled_at, 'subscription', `${item.plan_name} subscription cancelled`);
    add(item.ended_at, 'subscription', `${item.plan_name} subscription ended`);
  }
  for (const item of commerce.library || []) if (item.source === 'complimentary') add(item.granted_at, 'library', `Complimentary access to ${item.title || item.product}`);
  return events.sort((a, b) => new Date(b.at) - new Date(a.at));
}

// Library, purchases, subscriptions and challenge facts for one member.
// Content-free: no answers, payment card details or Stripe secrets.
async function memberCommerce(memberId, live) {
  const [library, orders, subscriptions, challenge, challengeEvents] = await Promise.all([
    db.sql`
      SELECT e.id, e.product, p.title, p.price_type, e.source, e.granted_at, e.expires_at, e.revoked_at, e.reason, l.reference
      FROM education_entitlements e
      LEFT JOIN education_products p ON p.slug = e.product
      LEFT JOIN education_licences l ON l.user_id = e.user_id AND l.product = e.product
      WHERE e.user_id = ${memberId} ORDER BY e.granted_at DESC
    `,
    db.sql`
      SELECT o.id, o.state, o.created_at, o.paid_at, o.updated_at, o.payment_intent, o.refunded, o.discount, i.title, i.product, i.amount, i.currency
      FROM education_orders o JOIN education_order_items i ON i.order_id = o.id
      WHERE o.user_id = ${memberId} AND o.livemode = ${live} ORDER BY o.created_at DESC
    `,
    db.sql`
      SELECT s.id, s.status, s.cancel_at_period_end, s.current_period_end, s.started_at, s.canceled_at, s.ended_at, s.created_at, s.stripe_subscription,
        mp.name AS plan_name, price.amount, price.currency, price.billing_interval,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status, 'amount_paid', i.amount_paid,
          'amount_refunded', i.amount_refunded, 'currency', i.currency, 'paid_at', i.paid_at) ORDER BY COALESCE(i.paid_at, i.created_at) DESC)
          FROM membership_invoices i WHERE i.subscription_id = s.id), '[]'::jsonb) AS invoices
      FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug = s.plan JOIN membership_plan_prices price ON price.id = s.price_id
      WHERE s.user_id = ${memberId} AND s.livemode = ${live} AND s.status <> 'pending' ORDER BY s.created_at DESC
    `,
    db.sql`
      SELECT status, registered_at, start_date::text AS start_date, expected_completion_date::text AS expected_completion_date,
        completed_at, withdrawn_at, final_assessment_at, first_guide_download_at, reminders_opt_in
      FROM challenge_participants WHERE user_id = ${memberId} AND challenge_id = ${CHALLENGE_ID}
    `,
    db.sql`SELECT event_type, created_at FROM challenge_events WHERE user_id = ${memberId} AND challenge_id = ${CHALLENGE_ID} ORDER BY created_at`,
  ]);
  const guideEvents = challengeEvents.filter((event) => ['guide_downloaded', 'guide_viewed'].includes(event.event_type));
  return {
    library,
    orders,
    subscriptions,
    challenge: challenge[0] ? {
      ...challenge[0],
      guideDownloads: guideEvents.filter((event) => event.event_type === 'guide_downloaded').length,
      guideViews: guideEvents.filter((event) => event.event_type === 'guide_viewed').length,
      lastGuideAt: guideEvents.at(-1)?.created_at || null,
      certificateDownloads: challengeEvents.filter((event) => event.event_type === 'certificate_downloaded').length,
    } : null,
    challengeEvents,
  };
}

function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

// Member management for allowlisted administrators. Every list, view and
// reminder is checked on the server and written to the admin access log.
export default async function adminMembers(request, context) {
  const { user, response } = await requireAdmin();
  if (response) return response;
  const url = new URL(request.url);
  const live = isLiveEnvironment(context);

  if (request.method === 'GET') {
    // A member's profile picture, for admins only. Each view is recorded.
    const avatarFor = url.searchParams.get('avatar');
    if (avatarFor) {
      const [profile] = await db.sql`SELECT avatar_key FROM profiles WHERE id = ${avatarFor}`;
      if (!profile?.avatar_key) return new Response(null, { status: 404, headers: noStore });
      const data = await avatarStore().get(profile.avatar_key, { type: 'arrayBuffer' });
      if (!data) return new Response(null, { status: 404, headers: noStore });
      return new Response(data, { headers: { ...noStore, 'Content-Type': imageType(new Uint8Array(data)) || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
    }

    const memberId = url.searchParams.get('member');
    if (memberId) {
      const account = await loadIdentityAccount(memberId);
      const result = await loadMemberRecord(user.id, memberId, account, async (query) => {
        await logAdminAccess(query, user.id, memberId, 'view_member_record', 'profile', memberId);
        // Private admin notes only; members' own notes stay with their check-ins.
        const notes = await query(`
          SELECT n.id, n.body, n.created_at, n.submission_id, n.author_user_id, a.display_name AS author_name
          FROM member_progress_notes n LEFT JOIN profiles a ON a.id = n.author_user_id
          WHERE n.user_id = $1 AND n.visibility = 'admin_private' ORDER BY n.created_at DESC
        `, [memberId]);
        const [messages] = await query(`
          SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'new')::int AS unread,
            COUNT(*) FILTER (WHERE status = 'new' AND topic = 'Practical support')::int AS support
          FROM member_messages WHERE user_id = $1
        `, [memberId]);
        return { progress: await progressHistory(query, memberId), notes, messages };
      }, { live });
      if (!result) return json({ error: 'Member not found.' }, 404);
      const referrals = await referralRows({ referrerId: memberId });
      const commerce = await memberCommerce(memberId, live);
      const { challengeEvents, ...commerceView } = commerce;
      return json({ ...result, ...commerceView, live, referrals, timeline: memberTimeline(result, referrals, commerce), emailDelivery: emailDeliveryConfigured() });
    }

    const accounts = await loadIdentityAccounts();
    const reconciliation = await reconcileIdentityAccounts(accounts);
    const view = url.searchParams.get('view');
    const params = Object.fromEntries(['q', 'filter', 'sort', 'page', 'pageSize', ...advancedFilterKeys].map((key) => [key, url.searchParams.get(key) || undefined]));
    const action = view === 'referrals' ? 'list_referrals' : params.q ? 'search_members' : 'list_members';
    const members = await loadMembers(user.id, {
      accounts,
      live,
      log: (query) => logAdminAccess(query, user.id, null, action, null, null, params.filter && params.filter !== 'all' ? `filter: ${params.filter}` : null),
    });
    const result = { members, extra: view === 'list' || view === 'ids' ? null : await communicationSummary(user.id) };

    const summary = summariseMembers(result.members, accounts);
    if (view === 'referrals') {
      // Milestone filters keep every referral that has reached a stage, even
      // after it has moved on, so each card opens exactly the rows it counts.
      const milestone = url.searchParams.get('milestone') || 'created';
      if (!referralMilestones[milestone]) return json({ error: 'Unknown referral filter.' }, 422);
      const term = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 100);
      const rows = (await referralRows()).filter(referralMilestones[milestone].test)
        .filter((row) => !term || `${row.referrer_name || ''} ${row.recipient_name || ''} ${row.recipient_email || ''} ${row.registered_name || ''}`.toLowerCase().includes(term));
      const size = Math.min(100, Math.max(10, Number(url.searchParams.get('pageSize')) || 50));
      const pages = Math.max(1, Math.ceil(rows.length / size));
      const page = Math.min(pages, Math.max(1, Number(url.searchParams.get('page')) || 1));
      return json({ summary, communications: result.extra, milestone, total: rows.length, page, pages, referrals: rows.slice((page - 1) * size, page * size) });
    }
    if (params.filter && !memberFilters[params.filter]) return json({ error: 'Unknown filter.' }, 422);
    if (view === 'ids') {
      // Every member matching the current filters, for bulk reminders (the
      // reminder preview accepts up to 200 at once).
      const all = filterMembers(result.members, { ...params, page: 1, pageSize: Infinity });
      return json({ total: all.total, ids: all.members.slice(0, 200).map((member) => member.id), capped: all.total > 200 });
    }
    return json({
      summary,
      live,
      emailDelivery: emailDeliveryConfigured(),
      communications: result.extra,
      identity: { available: reconciliation.available, reconciled: reconciliation.created },
      ...filterMembers(result.members, params),
    });
  }

  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  try {
    verifyRequestOrigin(request);
  } catch {
    return json({ error: 'This request could not be accepted.' }, 403);
  }
  const body = await request.json().catch(() => ({}));
  if (body?.action === 'send_verification_reminder') return sendVerificationReminder(user.id, body.member, live);
  const accounts = await loadIdentityAccounts();

  if (body.action === 'preview_reminders') {
    const preview = await previewReminders(user.id, body.type, body.members, accounts);
    if (preview.error) return json({ error: preview.error }, 422);
    const { eligibleMembers, ...rest } = preview;
    return json(rest);
  }
  if (body.action === 'send_reminders') {
    // The browser shows the preview first; this flag records that the admin confirmed it.
    if (body.confirm !== true) return json({ error: 'Please review and confirm the reminder before sending.' }, 422);
    const result = await sendReminders(user.id, body.type, body.members, accounts);
    if (result.error) return json({ error: result.error }, 422);
    return json({ ok: true, ...result });
  }
  return json({ error: 'Unknown action.' }, 422);
}

export const config = { path: '/api/admin/members' };
