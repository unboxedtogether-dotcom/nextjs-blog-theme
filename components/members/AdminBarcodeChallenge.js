import { useCallback, useEffect, useState } from 'react';
import BrandLoader from '../BrandLoader';
import { StatusPill, formatDate, formatDay, postJson, readJson } from './AdminUi';
import { statusLabels } from '../../utils/barcode-challenge/schedule.mjs';

const pct = (value) => (value === null || value === undefined ? 'n/a' : `${value}%`);

function WeeklyChart({ weeks }) {
  if (!weeks.length) return <p className="dashboard-note">No one has joined in the last 26 weeks yet.</p>;
  const max = Math.max(...weeks.map((week) => week.joined), 1);
  return (
    <figure className="bc-admin-chart">
      <figcaption>Members joining the challenge per week (last 26 weeks)</figcaption>
      <ol className="bc-bars">
        {weeks.map((week) => (
          <li key={week.week} style={{ '--h': `${(week.joined / max) * 100}%` }}>
            <span className="bc-bars__bar" aria-hidden="true" />
            <span className="bc-bars__value">{week.joined}</span>
            <span className="bc-bars__label">{formatDay(week.week).replace(/ \d{4}$/, '')}</span>
            <span className="sr-only">Week of {formatDay(week.week)}: {week.joined} joined, {week.scheduled} chose a start date</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Testimonials() {
  const [state, setState] = useState({ loading: true, error: '', items: [] });
  const load = useCallback(() => fetch('/api/admin/barcode-challenge?view=testimonials').then((response) => readJson(response, 'Testimonials could not be loaded.'))
    .then((data) => setState({ loading: false, error: '', items: data.testimonials })).catch((error) => setState({ loading: false, error: error.message, items: [] })), []);
  useEffect(() => { load(); }, [load]);
  const decide = async (id, status) => {
    try { await readJson(await postJson('/api/admin/barcode-challenge', { action: 'testimonial_status', id, status }), 'Could not update.'); load(); } catch (error) { setState((current) => ({ ...current, error: error.message })); }
  };
  if (state.loading) return <BrandLoader label="Loading testimonials…" />;
  return (
    <section className="profile-panel">
      <h2>Testimonials</h2>
      <p className="dashboard-note">Only testimonials whose author ticked “you may publish this” can be approved. Approved ones appear on the public challenge page with the name the member chose.</p>
      {state.error && <p className="onboarding-error" role="alert">{state.error}</p>}
      {!state.items.length ? <p>No testimonials yet.</p> : (
        <ul className="admin-messages">
          {state.items.map((item) => (
            <li key={item.id} className={item.status === 'submitted' ? 'is-new' : ''}>
              <div><strong>{item.member_name || 'Member'}</strong> · shown as “{item.display_name || 'no name'}” · {formatDate(item.created_at)} · <StatusPill tone={{ submitted: 'amber', approved: 'green', declined: 'grey', withdrawn: 'grey' }[item.status]}>{item.status}</StatusPill> · {item.publish_consent ? 'publication consent given' : 'private — not for publication'}</div>
              <p>{item.body}</p>
              {item.status !== 'withdrawn' && (
                <div className="card-actions">
                  {item.publish_consent && item.status !== 'approved' && <button className="member-button" type="button" onClick={() => decide(item.id, 'approved')}>Approve and publish</button>}
                  {item.status !== 'declined' && <button className="member-button secondary" type="button" onClick={() => decide(item.id, 'declined')}>{item.status === 'approved' ? 'Unpublish' : 'Do not publish'}</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AdminBarcodeChallenge() {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  useEffect(() => {
    fetch('/api/admin/barcode-challenge').then((response) => readJson(response, 'Challenge figures could not be loaded.'))
      .then((data) => setState({ loading: false, error: '', data })).catch((error) => setState({ loading: false, error: error.message, data: null }));
  }, []);
  if (state.loading) return <BrandLoader label="Loading Barcode Challenge figures…" />;
  if (state.error) return <p className="onboarding-error" role="alert">{state.error}</p>;
  const { totals, statuses, rates, milestones, weekly, wellbeing, finalSummary, minGroupSize, finalResponses } = state.data;

  const cards = [
    ['Total participants', totals.participants],
    ['Unique members who downloaded or viewed the guide', totals.uniqueDownloaders],
    ['Total guide downloads', totals.downloads],
    ['Guide views (in browser)', totals.views],
    ...Object.entries(statuses).map(([key, value]) => [statusLabels[key], value]),
    ['Certificates downloaded', totals.certificates],
  ];
  const rateCards = [
    ['Registered members who joined', rates.membersWhoJoined, `${totals.participants} of ${totals.registeredMembers}`],
    ['Participants who downloaded the guide', rates.joinedWhoDownloaded, ''],
    ['Participants who have started', rates.joinedWhoStarted, `${totals.started}`],
    ['Baseline completed', rates.baseline, ''],
    ['Final assessment (of those reaching Day 30)', rates.finalAssessment, `${totals.reached30} reached Day 30`],
    ['Completed (of those reaching Day 30)', rates.completion, ''],
  ];

  return (
    <>
      <section className="profile-panel">
        <h2>Barcode Challenge management</h2>
        <p className="dashboard-note">Live figures from the database. Wellbeing and assessment results are self-reported and observational: they cannot show that the challenge caused any change. Groups smaller than {minGroupSize} are withheld so no individual can be identified.</p>
        <div className="admin-overview-grid bc-admin-grid">{cards.map(([label, value]) => <div key={label} className="bc-admin-stat"><strong>{value}</strong><span>{label}</span></div>)}</div>
        <h3>Conversion and completion</h3>
        <div className="admin-overview-grid bc-admin-grid">{rateCards.map(([label, value, detail]) => <div key={label} className="bc-admin-stat"><strong>{pct(value)}</strong><span>{label}</span>{detail && <small>{detail}</small>}</div>)}</div>
        <h3>Weekly check-in completion</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Check-in</th><th>Participants whose window has opened</th><th>Completed</th><th>Rate</th></tr></thead>
            <tbody>{milestones.map((item) => <tr key={item.key}><td>{item.key.replace('week', 'Week ')}</td><td>{item.due}</td><td>{item.done}</td><td>{pct(item.rate)}</td></tr>)}</tbody>
          </table>
        </div>
        <WeeklyChart weeks={weekly} />
        <p><a className="member-button secondary" href="/api/admin/barcode-challenge?export=csv" download>Export aggregated figures (CSV)</a></p>
        <p className="settings-note">The export contains only aggregated counts and averages, with small groups withheld. It contains no names, emails or individual answers. Every view and export is recorded in the admin access log.</p>
      </section>

      <section className="profile-panel">
        <h2>Self-reported wellbeing: baseline compared with a check-in from Day 21 onwards</h2>
        <p className="dashboard-note">Average scores out of 100 from the existing weighted wellbeing check-in (sleep 25%, mood 25%, energy and focus 20%, nutrition 20%, activity 10%), for participants who consented to progress tracking and answered both. Digestion and appetite are reported separately in the final assessment below.</p>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Area</th><th>Responses</th><th>Baseline average</th><th>Later average</th></tr></thead>
            <tbody>{wellbeing.map((row) => <tr key={row.key}><td>{row.label}</td><td>{row.responses}</td><td>{row.baseline ?? `Withheld (under ${minGroupSize})`}</td><td>{row.day30 ?? `Withheld (under ${minGroupSize})`}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="profile-panel">
        <h2>Final assessment answers</h2>
        <p className="dashboard-note">{finalResponses} final assessments submitted. Counts are hidden for any question with fewer than {minGroupSize} answers, and any option chosen by fewer than {minGroupSize} people is shown as “&lt;{minGroupSize}”.</p>
        <div className="bc-admin-finals">
          {finalSummary.map((question) => (
            <div key={question.key}>
              <h3>{question.label}</h3>
              <p className="bc-small">{question.responses} answered · {question.notAnswered} skipped</p>
              {question.responses < minGroupSize ? <p className="bc-small">Withheld — not enough responses yet.</p> : (
                <ul>{question.options.map((option) => <li key={option.option}><span>{option.option}</span><strong>{option.count}</strong></li>)}</ul>
              )}
            </div>
          ))}
        </div>
      </section>
      <Testimonials />
    </>
  );
}
