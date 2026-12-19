import { getDatabase } from '@netlify/database';
import { json, requireAdmin } from './_shared/admin-guard.mjs';
import { logAdminAccess, withMemberAccess } from './_shared/member-access.mjs';
import { loadIdentityAccounts } from './_shared/identity-accounts.mjs';
import {
  communicationSummary, emailStatusCounts, isLiveEnvironment, loadMembers, reconcileIdentityAccounts, summariseMembers,
} from './_shared/member-directory.mjs';
import { productReadiness } from './_shared/product-readiness.mjs';
import { deployContext } from './_shared/education.mjs';
import { addDays, londonDate, periodRange } from '../../utils/admin-reporting.mjs';
import { CHALLENGE_ID } from '../../utils/barcode-challenge/schedule.mjs';
import { systemChecks } from './_shared/system-status.mjs';

const db = getDatabase();
const DAY = 86400000;

// Bucket key for a UK calendar day ("YYYY-MM-DD") or hour ("YYYY-MM-DDTHH").
function bucketOf(key, bucket) {
  if (bucket === 'hour') return key;
  const day = key.slice(0, 10);
  if (bucket === 'day') return day;
  if (bucket === 'month') return day.slice(0, 7);
  const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

// Every bucket in the range, so quiet days show as zero rather than vanishing.
function bucketKeys(range, earliest) {
  const keys = [];
  const startDate = range.startDate || earliest || range.endDate;
  if (range.bucket === 'hour') {
    const currentHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    for (let hour = 0; hour <= currentHour; hour += 1) keys.push(`${range.endDate}T${String(hour).padStart(2, '0')}`);
    return keys;
  }
  let day = startDate;
  while (day <= range.endDate && keys.length < 800) {
    const key = bucketOf(day, range.bucket);
    if (keys.at(-1) !== key) keys.push(key);
    day = addDays(day, 1);
  }
  return keys;
}

// One series: counts (and optionally amounts) per bucket, from rows of {k, n, amount}.
function series(rows, keys, bucket) {
  const totals = new Map(keys.map((key) => [key, { n: 0, amount: 0 }]));
  for (const row of rows) {
    const key = bucketOf(row.k, bucket);
    const entry = totals.get(key);
    if (entry) { entry.n += Number(row.n) || 0; entry.amount += Number(row.amount) || 0; }
  }
  return keys.map((key) => ({ key, ...totals.get(key) }));
}

const londonKey = (column, bucket) => (bucket === 'hour'
  ? `to_char(timezone('Europe/London', ${column}), 'YYYY-MM-DD"T"HH24')`
  : `to_char(timezone('Europe/London', ${column}), 'YYYY-MM-DD')`);

async function countByBucket(sql, column, range, params = []) {
  const text = sql.replace('{key}', londonKey(column, range.bucket));
  const rows = await db.pool.query(text, [range.start, range.end, ...params]);
  return rows.rows;
}

function memberRows(members, field, range) {
  const start = range.start ? Date.parse(range.start) : -Infinity;
  const end = Date.parse(range.end);
  const rows = [];
  for (const member of members) {
    const at = member[field] ? new Date(member[field]).getTime() : null;
    if (at === null || at < start || at >= end) continue;
    const day = londonDate(at);
    const key = range.bucket === 'hour'
      ? `${day}T${new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(new Date(at))}`
      : day;
    rows.push({ k: key, n: 1 });
  }
  return rows;
}

// Daily management list. Each item counts one underlying issue once and
// links to the exact filtered records behind it.
function attentionItems(data) {
  const { summary, comms, messages, prospects, reviews, testimonials, applications, unfulfilled, subscriptionProblems, disputes, products, failedEmails, system } = data;
  const items = [
    { key: 'messages', count: messages.general, label: (n) => `new ${n === 1 ? 'message' : 'messages'} from members`, action: 'Read messages', target: { tab: 'messages', status: 'new', topic: 'general' }, tone: 'amber' },
    { key: 'member_support', count: messages.support, label: (n) => `${n === 1 ? 'member is' : 'members are'} asking for practical support`, action: 'View requests', target: { tab: 'messages', status: 'new', topic: 'support' }, tone: 'red' },
    { key: 'prospect_support', count: comms.support.prospects, label: (n) => `prospective ${n === 1 ? 'member is' : 'members are'} asking for personal support`, action: 'View requests', target: { tab: 'prospects', support: 'new' }, tone: 'red' },
    { key: 'unverified', count: summary.unverified, label: (n) => `${n === 1 ? 'member has' : 'members have'} not verified their email address yet`, action: 'View members', target: { tab: 'members', filter: 'unverified' }, tone: 'grey' },
    { key: 'welcome', count: summary.awaitingOnboarding, label: (n) => `verified ${n === 1 ? 'member has' : 'members have'} not completed the welcome questionnaire`, action: 'View members', target: { tab: 'members', filter: 'awaiting_onboarding' }, tone: 'amber' },
    { key: 'overdue', count: summary.checkinOverdue, label: (n) => `${n === 1 ? 'member has' : 'members have'} an overdue weekly check-in`, action: 'View members', target: { tab: 'members', filter: 'checkin_overdue' }, tone: 'red' },
    { key: 'remind', count: summary.remindAny, label: (n) => `${n === 1 ? 'member can' : 'members can'} be sent a reminder now`, action: 'Choose reminders', target: { tab: 'members', filter: 'can_remind_any' }, tone: 'blue' },
    { key: 'emails', count: failedEmails, label: (n) => `${n === 1 ? 'email' : 'emails'} failed, bounced or were marked as spam in the last 30 days`, action: 'Review emails', target: { tab: 'emails', status: 'problems', days: '30' }, tone: 'red' },
    { key: 'reviews', count: reviews, label: (n) => `book ${n === 1 ? 'review is' : 'reviews are'} waiting for moderation`, action: 'Moderate reviews', target: { tab: 'reviews', status: 'pending' }, tone: 'amber' },
    { key: 'testimonials', count: testimonials, label: (n) => `Barcode Challenge ${n === 1 ? 'testimonial is' : 'testimonials are'} waiting for a decision`, action: 'Review testimonials', target: { tab: 'testimonials', status: 'submitted' }, tone: 'amber' },
    { key: 'applications', count: applications, label: (n) => `Local Food Network ${n === 1 ? 'application is' : 'applications are'} awaiting review`, action: 'Review applications', target: { tab: 'food_network', status: 'open' }, tone: 'amber' },
    { key: 'unfulfilled', count: unfulfilled, label: (n) => `paid ${n === 1 ? 'order does' : 'orders do'} not have active library access`, action: 'Review orders', target: { tab: 'sales', status: 'paid', fulfilment: 'unfulfilled' }, tone: 'red' },
    { key: 'subscription_problems', count: subscriptionProblems, label: (n) => `${n === 1 ? 'subscription has' : 'subscriptions have'} a payment problem (past due, unpaid or incomplete)`, action: 'Review subscriptions', target: { tab: 'subscriptions', status: 'problem' }, tone: 'red' },
    { key: 'disputes', count: disputes, label: (n) => `${n === 1 ? 'order is' : 'orders are'} disputed`, action: 'Review orders', target: { tab: 'sales', status: 'disputed' }, tone: 'red' },
    { key: 'products', count: products, label: (n) => `published ${n === 1 ? 'product is' : 'products are'} missing required configuration`, action: 'Review products', target: { tab: 'education', readiness: 'attention' }, tone: 'red' },
    { key: 'system', count: system, label: (n) => `system ${n === 1 ? 'check needs' : 'checks need'} attention`, action: 'Open System status', target: { tab: 'status' }, tone: 'amber' },
  ];
  return items.filter((item) => item.count > 0).map(({ label, ...item }) => ({ ...item, label: label(item.count) }));
}

export async function loadAttentionData(adminId, { members, summary, deployment, live, includeSystem = true }) {
  const comms = await communicationSummary(adminId);
  const [messages] = await withMemberAccess(adminId, (query) => query(`
    SELECT COUNT(*) FILTER (WHERE status = 'new' AND topic <> 'Practical support')::int AS general,
      COUNT(*) FILTER (WHERE status = 'new' AND topic = 'Practical support')::int AS support,
      COUNT(*) FILTER (WHERE status = 'new')::int AS unread
    FROM member_messages
  `), 'admin');
  const [[reviews], [testimonials], [applications], [unfulfilled], [subscriptionProblems], [disputes], failed] = await Promise.all([
    db.sql`SELECT COUNT(*)::int AS n FROM book_reviews WHERE status = 'pending'`,
    db.sql`SELECT COUNT(*)::int AS n FROM challenge_testimonials WHERE challenge_id = ${CHALLENGE_ID} AND status = 'submitted'`,
    db.sql`SELECT COUNT(*)::int AS n FROM supplier_applications WHERE status IN ('submitted', 'under_review', 'info_requested')`,
    db.sql`
      SELECT COUNT(*)::int AS n FROM education_orders o JOIN education_order_items i ON i.order_id = o.id
      WHERE o.livemode = ${live} AND o.state = 'paid' AND NOT EXISTS (
        SELECT 1 FROM education_entitlements e WHERE e.user_id = o.user_id AND e.product = i.product AND e.source = 'purchase'
          AND e.source_ref = o.id::text AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at > now()))
    `,
    db.sql`SELECT COUNT(*)::int AS n FROM membership_subscriptions WHERE livemode = ${live} AND status IN ('past_due', 'unpaid', 'incomplete')`,
    db.sql`SELECT COUNT(*)::int AS n FROM education_orders WHERE livemode = ${live} AND state = 'disputed'`,
    emailStatusCounts({ since: new Date(Date.now() - 30 * DAY).toISOString() }),
  ]);
  const readiness = await productReadiness(deployment);
  const checks = includeSystem ? await systemChecks({ deployment, quick: true }) : [];
  const items = attentionItems({
    summary,
    comms,
    messages,
    reviews: reviews.n,
    testimonials: testimonials.n,
    applications: applications.n,
    unfulfilled: unfulfilled.n,
    subscriptionProblems: subscriptionProblems.n,
    disputes: disputes.n,
    failedEmails: failed.problems,
    products: readiness.filter((item) => item.needsAttention).length,
    system: checks.filter((check) => ['attention', 'configuration'].includes(check.status)).length,
    members,
  });
  return { items, messages, comms };
}

export default async function adminDashboard(request, context) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const { user, response } = await requireAdmin();
  if (response) return response;
  const url = new URL(request.url);
  const range = periodRange(url.searchParams.get('period') || '30d', { from: url.searchParams.get('from'), to: url.searchParams.get('to') });
  if (range.error) return json({ error: range.error }, 422);
  const deployment = deployContext(context);
  const live = isLiveEnvironment();
  const now = Date.now();

  const accounts = await loadIdentityAccounts();
  const reconciliation = await reconcileIdentityAccounts(accounts);
  const members = await loadMembers(user.id, { accounts, live, log: url.searchParams.get('view') === 'attention' ? null : (query) => logAdminAccess(query, user.id, null, 'view_dashboard', null, null, range.period) });
  const summary = summariseMembers(members, accounts, now);
  const attention = await loadAttentionData(user.id, { members, summary, deployment, live });
  if (url.searchParams.get('view') === 'attention') {
    return json({
      generatedAt: new Date(now).toISOString(),
      attention: attention.items,
      total: attention.items.reduce((sum, item) => sum + item.count, 0),
      unreadMessages: attention.messages.unread,
    });
  }

  const since30 = new Date(now - 30 * DAY).toISOString();
  const [[challenge], [subscriptions], sales30, [checkinTotals], emailAll] = await Promise.all([
    db.sql`SELECT COUNT(*)::int AS registrations, COUNT(*) FILTER (WHERE status <> 'withdrawn')::int AS participants FROM challenge_participants WHERE challenge_id = ${CHALLENGE_ID}`,
    db.sql`SELECT COUNT(*) FILTER (WHERE status IN ('active', 'trialing', 'past_due'))::int AS active,
      COUNT(*) FILTER (WHERE status IN ('active', 'trialing', 'past_due') AND cancel_at_period_end)::int AS cancelling
      FROM membership_subscriptions WHERE livemode = ${live}`,
    db.sql`SELECT i.currency, COUNT(*)::int AS orders, COALESCE(SUM(i.amount), 0)::int AS amount, COALESCE(SUM(o.refunded), 0)::int AS refunded
      FROM education_orders o JOIN education_order_items i ON i.order_id = o.id
      WHERE o.livemode = ${live} AND o.paid_at IS NOT NULL AND o.paid_at >= ${since30} GROUP BY i.currency`,
    db.sql`SELECT COUNT(*)::int AS submissions, COUNT(DISTINCT user_id)::int AS members
      FROM member_form_submissions WHERE form_type = 'weekly_checkin' AND revision_of IS NULL`,
    emailStatusCounts(),
  ]);

  // Activity in the selected period, bucketed by UK day, week or month.
  const between = (column) => `($1::timestamptz IS NULL OR ${column} >= $1) AND ${column} < $2`;
  const [registrations, checkins, baselines, orders, newSubs, cancelled, guide, emailsSent] = await Promise.all([
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n FROM challenge_participants WHERE challenge_id = $3 AND ${between('registered_at')} GROUP BY 1`, 'registered_at', range, [CHALLENGE_ID]),
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n, COUNT(DISTINCT user_id)::int AS members FROM member_form_submissions WHERE form_type = 'weekly_checkin' AND revision_of IS NULL AND ${between('submitted_at')} GROUP BY 1`, 'submitted_at', range),
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n FROM member_form_submissions WHERE form_type = 'baseline_wellbeing' AND revision_of IS NULL AND ${between('submitted_at')} GROUP BY 1`, 'submitted_at', range),
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n, COALESCE(SUM(i.amount), 0)::int AS amount FROM education_orders o JOIN education_order_items i ON i.order_id = o.id WHERE o.livemode = $3 AND o.paid_at IS NOT NULL AND ${between('o.paid_at')} GROUP BY 1`, 'o.paid_at', range, [live]),
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n FROM membership_subscriptions WHERE livemode = $3 AND started_at IS NOT NULL AND ${between('started_at')} GROUP BY 1`, 'started_at', range, [live]),
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n FROM membership_subscriptions WHERE livemode = $3 AND canceled_at IS NOT NULL AND ${between('canceled_at')} GROUP BY 1`, 'canceled_at', range, [live]),
    countByBucket(`SELECT {key} AS k, COUNT(*) FILTER (WHERE event_type = 'guide_downloaded')::int AS n, COUNT(*) FILTER (WHERE event_type = 'guide_viewed')::int AS amount FROM challenge_events WHERE challenge_id = $3 AND event_type IN ('guide_downloaded', 'guide_viewed') AND ${between('created_at')} GROUP BY 1`, 'created_at', range, [CHALLENGE_ID]),
    countByBucket(`SELECT {key} AS k, COUNT(*)::int AS n FROM email_outbox WHERE sent_at IS NOT NULL AND ${between('sent_at')} GROUP BY 1`, 'sent_at', range),
  ]);
  const [periodCheckinMembers] = (await db.pool.query(`SELECT COUNT(DISTINCT user_id)::int AS n FROM member_form_submissions WHERE form_type = 'weekly_checkin' AND revision_of IS NULL AND ${between('submitted_at')}`, [range.start, range.end])).rows;
  const [guideUsers] = (await db.pool.query(`SELECT COUNT(DISTINCT user_id)::int AS n FROM challenge_events WHERE challenge_id = $3 AND event_type IN ('guide_downloaded', 'guide_viewed') AND ${between('created_at')}`, [range.start, range.end, CHALLENGE_ID])).rows;
  const [salesPeriod] = (await db.pool.query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(i.amount), 0)::int AS amount, MIN(i.currency) AS currency FROM education_orders o JOIN education_order_items i ON i.order_id = o.id WHERE o.livemode = $3 AND o.paid_at IS NOT NULL AND ${between('o.paid_at')}`, [range.start, range.end, live])).rows;
  const [emailProblems] = (await db.pool.query(`SELECT COUNT(*)::int AS n FROM email_outbox WHERE status IN ('failed', 'bounced', 'complained') AND ${between('created_at')}`, [range.start, range.end])).rows;

  const earliest = members.reduce((min, member) => (member.signed_up_at && (!min || member.signed_up_at < min) ? member.signed_up_at : min), null);
  const keys = bucketKeys(range, earliest ? londonDate(new Date(earliest).getTime()) : null);
  const joined = memberRows(members, 'signed_up_at', range);
  const welcome = memberRows(members, 'welcome_completed_at', range);
  const total = (rows) => rows.reduce((sum, row) => sum + (Number(row.n) || 0), 0);

  const charts = [
    { key: 'members', title: 'Membership growth', unit: 'new members', series: series(joined, keys, range.bucket) },
    { key: 'challenge', title: 'Barcode Challenge registrations', unit: 'registrations', series: series(registrations, keys, range.bucket) },
    { key: 'questionnaires', title: 'Welcome questionnaires completed', unit: 'completed', series: series(welcome, keys, range.bucket) },
    { key: 'engagement', title: 'Member engagement (weekly check-ins submitted)', unit: 'check-ins', series: series(checkins, keys, range.bucket) },
    { key: 'sales', title: 'Confirmed one-off sales', unit: 'orders', money: true, series: series(orders, keys, range.bucket) },
    { key: 'subscriptions', title: 'New paid subscriptions', unit: 'subscriptions', series: series(newSubs, keys, range.bucket) },
  ];

  const currency = sales30[0]?.currency || 'gbp';
  return json({
    generatedAt: new Date(now).toISOString(),
    environment: { live, deployment: deployment || 'unknown' },
    range,
    identity: { available: reconciliation.available, reconciled: reconciliation.created },
    primary: {
      members: summary.members,
      newLast7Days: summary.newThisWeek,
      activeLast30Days: summary.active,
      challengeParticipants: challenge.participants,
      challengeRegistrations: challenge.registrations,
      activeSubscriptions: subscriptions.active,
      cancellingSubscriptions: subscriptions.cancelling,
      salesLast30Days: { orders: sales30.reduce((sum, row) => sum + row.orders, 0), amount: sales30.reduce((sum, row) => sum + row.amount, 0), currency, byCurrency: sales30 },
      unreadMessages: attention.messages.unread,
      attention: attention.items.reduce((sum, item) => sum + item.count, 0),
    },
    attention: attention.items,
    periodSummary: {
      newMembers: total(joined),
      challengeRegistrations: total(registrations),
      welcomeCompleted: total(welcome),
      baselines: total(baselines),
      checkinSubmissions: total(checkins),
      checkinMembers: periodCheckinMembers.n,
      guideDownloads: total(guide),
      guideViews: guide.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
      guideUsers: guideUsers.n,
      sales: { orders: salesPeriod.n, amount: salesPeriod.amount, currency: salesPeriod.currency || currency },
      newSubscriptions: total(newSubs),
      cancelledSubscriptions: total(cancelled),
      emailsAccepted: total(emailsSent),
      emailProblems: emailProblems.n,
    },
    charts,
    details: {
      summary,
      checkins: { submissions: checkinTotals.submissions, members: checkinTotals.members },
      emails: emailAll,
      emailDelivery: { configured: attention.comms.emails.deliveryConfigured, webhook: attention.comms.emails.webhookConfigured },
      referrals: attention.comms.referrals,
    },
  });
}

export const config = { path: '/api/admin/dashboard' };
