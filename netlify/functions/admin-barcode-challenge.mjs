import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { authoriseAdmin, logAdminAccess, notAllowlistedMessage, withMemberAccess } from './_shared/member-access.mjs';
import { loadProgressEntries } from './_shared/progress-store.mjs';
import {
  CHALLENGE_ID, MIN_GROUP_SIZE, addDays, effectiveStatus, finalAssessment, milestoneStates, progressSummary, suppress, ukToday,
} from '../../utils/barcode-challenge/schedule.mjs';
import { scoreCategories } from '../../utils/progress-checkin.mjs';

// Barcode Challenge management. Figures are aggregated; any group smaller
// than MIN_GROUP_SIZE is withheld so individuals cannot be singled out.
// Self-reported and observational: nothing here shows cause and effect.

const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const rate = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);
const mean = (values) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null);

async function buildStats(query) {
  const today = ukToday();
  const participants = await query(`
    SELECT user_id, status, registered_at, first_guide_download_at, start_date::text AS start_date, completed_at, final_assessment_at
    FROM challenge_participants WHERE challenge_id = $1
  `, [CHALLENGE_ID]);
  const [events] = await query(`
    SELECT COUNT(*) FILTER (WHERE event_type = 'guide_downloaded')::int AS downloads,
      COUNT(*) FILTER (WHERE event_type = 'guide_viewed')::int AS views,
      COUNT(DISTINCT user_id) FILTER (WHERE event_type IN ('guide_downloaded', 'guide_viewed'))::int AS unique_downloaders,
      COUNT(*) FILTER (WHERE event_type = 'certificate_downloaded')::int AS certificates
    FROM challenge_events WHERE challenge_id = $1
  `, [CHALLENGE_ID]);
  const [members] = await query('SELECT COUNT(*)::int AS total FROM profiles');
  const ids = participants.map((row) => row.user_id);
  const baselines = new Set((await query('SELECT user_id FROM member_baselines WHERE user_id = ANY($1::text[])', [ids])).map((row) => row.user_id));
  const checkinRows = await query(`
    SELECT user_id, COALESCE(entry_date, timezone('Europe/London', submitted_at)::date)::text AS day
    FROM member_form_submissions WHERE form_type = 'weekly_checkin' AND revision_of IS NULL AND user_id = ANY($1::text[]) ORDER BY 2
  `, [ids]);
  const checkins = new Map();
  for (const row of checkinRows) checkins.set(row.user_id, [...(checkins.get(row.user_id) || []), row.day]);

  const statusCounts = { registered: 0, scheduled: 0, active: 0, completed: 0, withdrawn: 0 };
  const milestoneTotals = {};
  let started = 0;
  let reached30 = 0;
  let completedOf30 = 0;
  let finalOf30 = 0;
  for (const row of participants) {
    const status = effectiveStatus(row, today);
    statusCounts[status] += 1;
    if (!row.start_date || status === 'withdrawn') continue;
    if (row.start_date <= today) started += 1;
    const summary = progressSummary(row, today);
    if (summary.finished30Days) {
      reached30 += 1;
      if (status === 'completed') completedOf30 += 1;
      if (row.final_assessment_at) finalOf30 += 1;
    }
    for (const milestone of milestoneStates(row.start_date, today, { baselineDone: baselines.has(row.user_id), checkinDates: checkins.get(row.user_id) || [], finalDone: Boolean(row.final_assessment_at) })) {
      if (milestone.key === 'baseline' || milestone.key === 'final') continue;
      const total = milestoneTotals[milestone.key] || { due: 0, done: 0 };
      // Only milestones whose window has opened count towards the rate.
      if (milestone.state !== 'upcoming') total.due += 1;
      if (milestone.state === 'done') total.done += 1;
      milestoneTotals[milestone.key] = total;
    }
  }
  const notWithdrawn = participants.length - statusCounts.withdrawn;

  // Enrolments per week over the last 26 weeks.
  const weekly = await query(`
    SELECT to_char(date_trunc('week', timezone('Europe/London', registered_at)), 'YYYY-MM-DD') AS week, COUNT(*)::int AS joined,
      COUNT(*) FILTER (WHERE start_date IS NOT NULL)::int AS scheduled
    FROM challenge_participants WHERE challenge_id = $1 AND registered_at > NOW() - INTERVAL '26 weeks' GROUP BY 1 ORDER BY 1
  `, [CHALLENGE_ID]);

  // Baseline versus the latest check-in made during the challenge, for
  // participants who consented to progress tracking (RLS + consent checked).
  const consented = new Set((await query(`
    SELECT DISTINCT ON (user_id) user_id, action FROM member_consent_events
    WHERE consent_type = 'progress_tracking' AND user_id = ANY($1::text[]) ORDER BY user_id, recorded_at DESC
  `, [ids])).filter((row) => row.action === 'given').map((row) => row.user_id));
  const pairs = { overall: { before: [], after: [] } };
  for (const category of scoreCategories) pairs[category.key] = { before: [], after: [] };
  for (const row of participants.slice(0, 500)) {
    if (!row.start_date || !consented.has(row.user_id) || !baselines.has(row.user_id)) continue;
    const { entries } = await loadProgressEntries(query, row.user_id);
    const baseline = entries.find((entry) => entry.formType === 'baseline_wellbeing');
    const since = addDays(row.start_date, 20);
    const latest = entries.filter((entry) => entry.formType === 'weekly_checkin' && (entry.entryDate || String(entry.submittedAt).slice(0, 10)) >= since).at(-1);
    if (!baseline || !latest) continue;
    if (baseline.overall !== null && latest.overall !== null) { pairs.overall.before.push(baseline.overall); pairs.overall.after.push(latest.overall); }
    for (const category of scoreCategories) {
      const before = baseline.categories?.[category.key];
      const after = latest.categories?.[category.key];
      if (before?.status === 'complete' && after?.status === 'complete') { pairs[category.key].before.push(before.score); pairs[category.key].after.push(after.score); }
    }
  }
  const wellbeing = Object.entries(pairs).map(([key, { before, after }]) => ({
    key,
    label: key === 'overall' ? 'Overall wellbeing score' : scoreCategories.find((item) => item.key === key).label,
    responses: before.length,
    baseline: before.length >= MIN_GROUP_SIZE ? mean(before) : null,
    day30: after.length >= MIN_GROUP_SIZE ? mean(after) : null,
  }));

  // Final assessment answers as counts per option.
  const finals = await query("SELECT answers FROM challenge_responses WHERE challenge_id = $1 AND response_type = 'final_assessment'", [CHALLENGE_ID]);
  const finalSummary = finalAssessment.map((question) => {
    const answered = finals.filter((row) => question.options.includes(row.answers?.[question.key]));
    return {
      key: question.key,
      label: question.label,
      responses: answered.length,
      notAnswered: finals.length - answered.length,
      options: question.options.map((option) => ({ option, count: answered.length >= MIN_GROUP_SIZE ? suppress(answered.filter((row) => row.answers[question.key] === option).length) ?? `<${MIN_GROUP_SIZE}` : null })),
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    minGroupSize: MIN_GROUP_SIZE,
    totals: {
      participants: participants.length,
      registeredMembers: members.total,
      uniqueDownloaders: events.unique_downloaders,
      downloads: events.downloads,
      views: events.views,
      certificates: events.certificates,
      started,
      reached30,
    },
    statuses: statusCounts,
    rates: {
      membersWhoJoined: rate(participants.length, members.total),
      joinedWhoDownloaded: rate(participants.filter((row) => row.first_guide_download_at).length, participants.length),
      joinedWhoStarted: rate(started, notWithdrawn),
      baseline: rate(participants.filter((row) => baselines.has(row.user_id) && row.status !== 'withdrawn').length, notWithdrawn),
      finalAssessment: rate(finalOf30, reached30),
      completion: rate(completedOf30, reached30),
    },
    milestones: ['week1', 'week2', 'week3', 'week4'].map((key) => ({ key, due: milestoneTotals[key]?.due || 0, done: milestoneTotals[key]?.done || 0, rate: rate(milestoneTotals[key]?.done || 0, milestoneTotals[key]?.due || 0) })),
    weekly,
    wellbeing,
    finalSummary,
    finalResponses: finals.length,
  };
}

function toCsv(stats) {
  const rows = [['section', 'measure', 'value', 'responses']];
  for (const [key, value] of Object.entries(stats.totals)) rows.push(['totals', key, value, '']);
  for (const [key, value] of Object.entries(stats.statuses)) rows.push(['status', key, value, '']);
  for (const [key, value] of Object.entries(stats.rates)) rows.push(['rate_percent', key, value ?? 'n/a', '']);
  for (const item of stats.milestones) rows.push(['checkin_completion_percent', item.key, item.rate ?? 'n/a', item.due]);
  for (const item of stats.weekly) rows.push(['joined_per_week', item.week, item.joined, '']);
  for (const item of stats.wellbeing) {
    rows.push(['wellbeing_baseline_mean', item.key, item.baseline ?? 'withheld', item.responses]);
    rows.push(['wellbeing_day30_mean', item.key, item.day30 ?? 'withheld', item.responses]);
  }
  for (const item of stats.finalSummary) for (const option of item.options) rows.push([`final_${item.key}`, option.option, option.count ?? 'withheld', item.responses]);
  const cell = (value) => `"${String(value).replace(/"/g, '""')}"`;
  return `# Aggregated, self-reported data. Groups under ${stats.minGroupSize} are withheld. Observational only: no causal conclusions.\n${rows.map((row) => row.map(cell).join(',')).join('\n')}\n`;
}

export default async function adminBarcodeChallenge(request) {
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to continue.' }, { status: 401 });
  if (!(await authoriseAdmin(user))) return Response.json({ error: (user.roles || []).includes('admin') ? notAllowlistedMessage : 'You do not have access to challenge management.' }, { status: 403 });
  const url = new URL(request.url);

  if (request.method === 'GET') {
    const view = url.searchParams.get('view');
    if (view === 'testimonials') {
      const testimonials = await withMemberAccess(user.id, async (query) => {
        await logAdminAccess(query, user.id, null, 'challenge_view_testimonials');
        return query(`
          SELECT t.id, t.body, t.display_name, t.publish_consent, t.publish_consent_at, t.status, t.created_at, t.reviewed_at, p.display_name AS member_name
          FROM challenge_testimonials t LEFT JOIN profiles p ON p.id = t.user_id WHERE t.challenge_id = $1 ORDER BY (t.status = 'submitted') DESC, t.created_at DESC LIMIT 300
        `, [CHALLENGE_ID]);
      }, 'admin');
      return Response.json({ testimonials }, { headers: noStore });
    }
    const stats = await withMemberAccess(user.id, async (query) => {
      await logAdminAccess(query, user.id, null, url.searchParams.get('export') === 'csv' ? 'challenge_export_aggregate' : 'challenge_view_stats');
      return buildStats(query);
    }, 'admin');
    if (url.searchParams.get('export') === 'csv') {
      return new Response(toCsv(stats), { headers: { ...noStore, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="barcode-challenge-aggregate-${stats.generatedAt.slice(0, 10)}.csv"` } });
    }
    return Response.json(stats, { headers: noStore });
  }

  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  verifyRequestOrigin(request);
  const body = await request.json().catch(() => ({}));
  if (body.action === 'testimonial_status' && /^[0-9a-f-]{36}$/i.test(body.id || '') && ['approved', 'declined'].includes(body.status)) {
    const result = await withMemberAccess(user.id, async (query) => {
      const rows = await query(`
        UPDATE challenge_testimonials SET status = $2, reviewed_by = $3, reviewed_at = NOW()
        WHERE id = $1 AND ($2 <> 'approved' OR publish_consent) AND status <> 'withdrawn' RETURNING id
      `, [body.id, body.status, user.id]);
      if (rows.length) await logAdminAccess(query, user.id, null, 'challenge_testimonial_status', 'testimonial', body.id, body.status);
      return rows.length;
    }, 'admin');
    if (!result) return Response.json({ error: 'Only testimonials with publication consent can be approved, and withdrawn ones cannot be changed.' }, { status: 422 });
    return Response.json({ ok: true }, { headers: noStore });
  }
  return Response.json({ error: 'Unknown action.' }, { status: 422 });
}

export const config = { path: '/api/admin/barcode-challenge' };
