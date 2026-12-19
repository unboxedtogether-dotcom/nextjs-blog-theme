import { useEffect, useState } from 'react';
import BrandLoader from '../BrandLoader';
import { Icon, StatusPill, formatDateTime, useAdminData } from './AdminUi';
import { emailStatusLabels, emailStatusTone, emailStatuses, referralMilestones } from '../../utils/member-status.mjs';
import { reportingPeriods } from '../../utils/admin-reporting.mjs';
import { formatMoney } from '../../utils/money.mjs';

const number = (value) => (value === null || value === undefined ? '—' : new Intl.NumberFormat('en-GB').format(value));

// Needs Attention: one line per outstanding issue, each opening the exact
// records behind it. Shared by the dashboard and its own menu page.
export function AttentionList({ items, onNavigate, compact = false }) {
  if (!items.length) {
    return (
      <div className="admin-caught-up" role="status">
        <StatusPill tone="green">All clear</StatusPill>
        <p><strong>You’re all caught up.</strong> Nothing needs attention right now.</p>
      </div>
    );
  }
  return (
    <ul className={`admin-attention${compact ? ' is-compact' : ''}`}>
      {items.map((item) => (
        <li key={item.key} className={`is-${item.tone}`}>
          <span className="admin-attention__count">{number(item.count)}</span>
          <span className="admin-attention__label">{item.label}</span>
          <button className="member-button secondary" type="button" onClick={() => onNavigate(item.target)}>{item.action}</button>
        </li>
      ))}
    </ul>
  );
}

// A compact bar chart with the figures available as a table for screen readers.
function BarChart({ chart, bucket }) {
  const max = Math.max(1, ...chart.series.map((point) => point.n));
  const total = chart.series.reduce((sum, point) => sum + point.n, 0);
  const amount = chart.series.reduce((sum, point) => sum + point.amount, 0);
  const label = (key) => {
    if (bucket === 'hour') return `${key.slice(11)}:00`;
    if (bucket === 'month') return new Date(`${key}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    return new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  };
  const ticks = chart.series.length > 1 ? [chart.series[0], chart.series[chart.series.length - 1]] : chart.series;
  return (
    <figure className="admin-chart">
      <figcaption><strong>{chart.title}</strong><span>{number(total)} {chart.unit}{chart.money && amount ? ` · ${formatMoney(amount)}` : ''}</span></figcaption>
      {total === 0 ? <p className="admin-chart__empty">None in this period.</p> : (
        <>
          <div className="admin-chart__bars" aria-hidden="true">
            {chart.series.map((point) => <span key={point.key} style={{ '--h': `${Math.max(point.n ? 4 : 0, (point.n / max) * 100)}%` }} title={`${label(point.key)}: ${point.n}`} />)}
          </div>
          <div className="admin-chart__axis" aria-hidden="true">{ticks.map((point) => <span key={point.key}>{label(point.key)}</span>)}</div>
          <table className="sr-only"><caption>{chart.title}</caption><tbody>{chart.series.filter((point) => point.n).map((point) => <tr key={point.key}><th scope="row">{label(point.key)}</th><td>{point.n}</td></tr>)}</tbody></table>
        </>
      )}
    </figure>
  );
}

// Choosing "Custom date range" shows the date fields; the dashboard only
// reloads once both dates are applied.
function PeriodPicker({ value, onChange }) {
  const [mode, setMode] = useState(value.period);
  const [custom, setCustom] = useState({ from: value.from || '', to: value.to || '' });
  return (
    <form className="admin-period" onSubmit={(event) => { event.preventDefault(); onChange({ period: 'custom', ...custom }); }}>
      <label htmlFor="dashboard-period">Reporting period</label>
      <select id="dashboard-period" className="wq-input" value={mode} onChange={(event) => { setMode(event.target.value); if (event.target.value !== 'custom') onChange({ period: event.target.value }); }}>
        {Object.entries(reportingPeriods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      {mode === 'custom' && (
        <>
          <label className="sr-only" htmlFor="dashboard-from">From</label>
          <input id="dashboard-from" className="wq-input" type="date" required value={custom.from} onChange={(event) => setCustom((old) => ({ ...old, from: event.target.value }))} />
          <label className="sr-only" htmlFor="dashboard-to">To</label>
          <input id="dashboard-to" className="wq-input" type="date" required value={custom.to} onChange={(event) => setCustom((old) => ({ ...old, to: event.target.value }))} />
          <button className="member-button secondary" type="submit">Apply</button>
        </>
      )}
    </form>
  );
}

export default function AdminOverview({ onNavigate, onAttention }) {
  const [period, setPeriod] = useState({ period: '30d' });
  const query = period.period === 'custom' ? `period=custom&from=${period.from}&to=${period.to}` : `period=${period.period}`;
  const { data, loading, error, reload } = useAdminData(`/api/admin/dashboard?${query}`);
  const total = data?.primary.attention;
  useEffect(() => { if (total !== undefined) onAttention?.(total); }, [total, data?.generatedAt, onAttention]);

  if (loading && !data) return <BrandLoader label="Loading the dashboard…" />;
  if (error && !data) return <div className="profile-panel"><p className="onboarding-error" role="alert">{error}</p><button className="member-button secondary" type="button" onClick={reload}>Try again</button></div>;
  const { primary, attention, periodSummary: ps, charts, details, range, identity, environment } = data;
  const { summary } = details;
  const go = (target) => () => onNavigate(target);
  const sales = primary.salesLast30Days;

  const cards = [
    ['Total registered members', number(primary.members), 'Everyone with a member account', { tab: 'members' }],
    ['New members', number(primary.newLast7Days), 'Joined in the last 7 days', { tab: 'members', filter: 'new_week' }],
    ['Active members', number(primary.activeLast30Days), 'Any recorded activity in the last 30 days', { tab: 'members', filter: 'active' }],
    ['Barcode Challenge participants', number(primary.challengeParticipants), `${number(primary.challengeRegistrations)} registrations including withdrawn`, { tab: 'barcode' }],
    ['Active paid subscriptions', number(primary.activeSubscriptions), primary.cancellingSubscriptions ? `${primary.cancellingSubscriptions} set to cancel at period end` : `${environment.live ? 'Live' : 'Test'} Stripe records`, { tab: 'subscriptions', status: 'paid' }],
    ['Confirmed sales', number(sales.orders), `Last 30 days · ${formatMoney(sales.amount, sales.currency)}`, { tab: 'sales', status: 'paid' }],
    ['Unread member messages', number(primary.unreadMessages), 'Including practical support requests', { tab: 'messages', status: 'new' }],
    ['Items requiring attention', number(primary.attention), `${attention.length} ${attention.length === 1 ? 'type of task' : 'types of task'}`, { tab: 'attention' }],
  ];
  const periodRows = [
    ['New members', ps.newMembers, { tab: 'members', filter: 'new_month' }],
    ['Barcode Challenge registrations', ps.challengeRegistrations, { tab: 'barcode_participation' }],
    ['Welcome questionnaires completed', ps.welcomeCompleted, { tab: 'members', filter: 'welcome_completed' }],
    ['Progress baselines recorded', ps.baselines, null],
    ['Weekly check-ins submitted', `${number(ps.checkinSubmissions)} from ${number(ps.checkinMembers)} ${ps.checkinMembers === 1 ? 'member' : 'members'}`, { tab: 'progress', view: 'submissions' }],
    ['Guide downloads and views', `${number(ps.guideDownloads)} downloads · ${number(ps.guideViews)} views · ${number(ps.guideUsers)} people`, { tab: 'barcode_guide' }],
    ['Confirmed one-off sales', `${number(ps.sales.orders)} · ${formatMoney(ps.sales.amount, ps.sales.currency)}`, { tab: 'sales', status: 'paid' }],
    ['New paid subscriptions', ps.newSubscriptions, { tab: 'subscriptions' }],
    ['Subscriptions cancelled', ps.cancelledSubscriptions, { tab: 'subscriptions', status: 'canceled' }],
    ['Emails accepted by the provider', ps.emailsAccepted, { tab: 'emails' }],
    ['Email problems (failed, bounced, complained)', ps.emailProblems, { tab: 'emails', status: 'problems' }],
  ];

  return (
    <div className="admin-dashboard">
      <header className="admin-page-head">
        <div>
          <h1>Team Dashboard</h1>
          <p>Everything you need to manage Unboxed Together, support our members and monitor our growth.</p>
        </div>
        <div className="admin-page-head__actions">
          <p className="admin-updated">Last updated <time dateTime={data.generatedAt}>{formatDateTime(data.generatedAt)}</time></p>
          <button className="member-button secondary" type="button" onClick={reload} disabled={loading}><Icon name="refresh" size={18} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </header>
      {error && <p className="onboarding-error" role="alert">{error}</p>}
      {!environment.live && <p className="admin-banner is-blue">Test environment: payment figures come from Stripe sandbox records, not live sales.</p>}
      {identity && !identity.available && <p className="admin-banner is-amber">Netlify Identity could not be reached, so accounts that have never signed in may be missing from member figures.</p>}

      <section className="profile-panel admin-needs" aria-labelledby="needs-attention">
        <div className="admin-panel-head">
          <h2 id="needs-attention">Needs Attention</h2>
          {attention.length > 0 && <button className="text-button" type="button" onClick={go({ tab: 'attention' })}>Open the full list</button>}
        </div>
        <AttentionList items={attention} onNavigate={onNavigate} />
      </section>

      <section aria-label="Key figures">
        <ul className="admin-kpis">
          {cards.map(([label, value, hint, target]) => (
            <li key={label}><button type="button" onClick={go(target)}><span className="admin-kpis__label">{label}</span><strong>{value}</strong><small>{hint}</small></button></li>
          ))}
        </ul>
      </section>

      <section className="profile-panel" aria-labelledby="period-activity">
        <div className="admin-panel-head">
          <h2 id="period-activity">Activity: {range.label}</h2>
          <PeriodPicker value={period} onChange={setPeriod} />
        </div>
        <p className="settings-note">UK time (Europe/London). {range.startDate ? `${range.startDate} to ${range.endDate} inclusive.` : `Everything up to ${range.endDate}.`}</p>
        <dl className="admin-period-summary">
          {periodRows.map(([label, value, target]) => (
            <div key={label}><dt>{label}</dt><dd>{target ? <button className="text-button inline" type="button" onClick={go(target)}>{typeof value === 'number' ? number(value) : value}</button> : number(value)}</dd></div>
          ))}
        </dl>
        <div className="admin-charts">{charts.map((chart) => <BarChart key={chart.key} chart={chart} bucket={range.bucket} />)}</div>
      </section>

      <details className="profile-panel admin-details">
        <summary><h2>Members and questionnaires</h2><span>{number(summary.members)} members · {number(summary.welcomeCompleted)} welcome questionnaires completed</span></summary>
        <ul className="admin-tiles is-interactive is-compact">
          {[
            ['Email not yet verified', summary.unverified, 'unverified'],
            ['Welcome questionnaire completed', summary.welcomeCompleted, 'welcome_completed'],
            ['Verified, welcome questionnaire not completed', summary.awaitingOnboarding, 'awaiting_onboarding'],
            ['Welcome questionnaire in progress', summary.welcomeInProgress, 'welcome_in_progress'],
            ['All 3 optional sections saved', summary.optionalCompleted, 'optional_completed'],
            ['Some optional sections saved', summary.optionalPartial, 'optional_partial'],
            ['No optional sections saved', summary.optionalNone, 'optional_none'],
            ['Progress tracking turned on', summary.progressTracking, 'progress_tracking'],
            ['Baseline not recorded yet', summary.baselineNeeded, 'baseline_needed'],
            ['Checked in this week', summary.checkedInThisWeek, 'checkin_completed'],
            ['Weekly check-in due', summary.checkinDue, 'checkin_due'],
            ['Missed 2 or more check-ins', summary.missedMultiple, 'missed_multiple'],
            ['Not responded to a reminder', summary.noResponse, 'no_response'],
            ['Reminder emails turned off', summary.remindersPaused, 'reminders_paused'],
          ].map(([label, value, filter]) => <li key={label}><button type="button" onClick={go({ tab: 'members', filter })}><strong>{number(value)}</strong><span>{label}</span></button></li>)}
          <li><button type="button" onClick={go({ tab: 'progress', view: 'submissions' })}><strong>{number(details.checkins.submissions)}</strong><span>Weekly check-ins submitted (all time) by {number(details.checkins.members)} {details.checkins.members === 1 ? 'member' : 'members'}</span></button></li>
        </ul>
        <p className="settings-note">Only the first welcome page is required: completing it is what “onboarded” means. Optional sections (pages 2 to 4) are counted only for members who completed the first page and are never overdue. Check-in submissions count each check-in once, even if it was later corrected.</p>
      </details>

      <details className="profile-panel admin-details">
        <summary><h2>Email delivery</h2><span>{number(details.emails.total)} emails · {number(details.emails.problems)} problems</span></summary>
        {!details.emailDelivery.configured && <p className="admin-banner is-red">Email delivery is not configured, so emails are held in the queue and not sent.</p>}
        {details.emailDelivery.configured && !details.emailDelivery.webhook && <p className="admin-banner is-amber">Delivery confirmations are not being received, so emails show “Accepted by provider” at most.</p>}
        <ul className="admin-tiles is-interactive is-compact">
          {emailStatuses.map((status) => (
            <li key={status}><button type="button" onClick={go({ tab: 'emails', status: `only_${status}` })}><strong>{number(details.emails.counts[status])}</strong><span><StatusPill tone={emailStatusTone[status]}>{emailStatusLabels[status]}</StatusPill></span></button></li>
          ))}
        </ul>
        <p className="settings-note">Each email is counted once, under its latest status. “Accepted by provider” means the email service took the message; it is only shown as delivered once the provider confirms delivery.</p>
      </details>

      <details className="profile-panel admin-details">
        <summary><h2>Referrals</h2><span>{number(details.referrals.created)} invitations · {number(details.referrals.registered)} registered</span></summary>
        <ul className="admin-tiles is-interactive is-compact">
          {Object.entries(referralMilestones).map(([key, item]) => (
            <li key={key}><button type="button" onClick={go({ tab: 'referrals', milestone: key })}><strong>{number(details.referrals.milestones[key])}</strong><span>{item.label}</span></button></li>
          ))}
          <li><button type="button" onClick={go({ tab: 'members', filter: 'has_referrals' })}><strong>{number(summary.withReferrals)}</strong><span>Members who have referred a friend</span></button></li>
        </ul>
        <p className="settings-note">Milestones are kept as a referral moves on: a friend who registered still counts under “Links opened”.</p>
      </details>
    </div>
  );
}
