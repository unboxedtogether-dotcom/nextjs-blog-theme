import { useState } from 'react';
import BrandLoader from '../BrandLoader';
import { ConfirmDialog, Pager, StatusPill, formatDate, formatDateTime, formatDay, postJson, readJson, useAdminData } from './AdminUi';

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

const testimonialStatuses = [['', 'All'], ['submitted', 'Awaiting review'], ['approved', 'Published'], ['declined', 'Not published'], ['withdrawn', 'Withdrawn by member']];
const testimonialTone = { submitted: 'amber', approved: 'green', declined: 'grey', withdrawn: 'grey' };
const testimonialLabel = { submitted: 'Awaiting review', approved: 'Published', declined: 'Not published', withdrawn: 'Withdrawn' };

export function Testimonials({ initialStatus = '', onChanged }) {
  const [status, setStatus] = useState(testimonialStatuses.some(([value]) => value === initialStatus) ? initialStatus : '');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState({ text: '', error: false });
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useAdminData(`/api/admin/barcode-challenge?view=testimonials&page=${page}${status ? `&status=${status}` : ''}`);
  const decide = async () => {
    setBusy(true);
    try {
      await readJson(await postJson('/api/admin/barcode-challenge', { action: 'testimonial_status', id: confirm.item.id, status: confirm.status }), 'The testimonial could not be updated.');
      setNotice({ text: confirm.status === 'approved' ? 'Published on the challenge page.' : 'Saved. It is not shown publicly.', error: false });
      setConfirm(null);
      reload();
      onChanged?.();
    } catch (failure) {
      setNotice({ text: failure.message, error: true });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };
  if (loading && !data) return <BrandLoader label="Loading testimonials…" />;
  const counts = data?.counts || { total: 0, submitted: 0, approved: 0 };
  return (
    <section className="profile-panel">
      <h2>Testimonials</h2>
      <p className="dashboard-note">Only testimonials whose author ticked “you may publish this” can be published. Published ones appear on the public challenge page with the name the member chose. {counts.submitted} awaiting review · {counts.approved} published · {counts.total} in total.</p>
      <div className="admin-filters">
        <label className="admin-field"><span>Show</span>
          <select className="wq-input" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>{testimonialStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
      </div>
      {(error || notice.text) && <p className={error || notice.error ? 'onboarding-error' : 'onboarding-success'} role={error || notice.error ? 'alert' : 'status'}>{error || notice.text}</p>}
      {!data?.testimonials.length ? <p className="admin-empty-state">{status ? 'No testimonials with this status.' : 'No testimonials have been submitted yet.'}</p> : (
        <ul className="admin-messages">
          {data.testimonials.map((item) => (
            <li key={item.id} className={item.status === 'submitted' ? 'is-new' : ''}>
              <div className="admin-wrap"><strong>{item.member_name || 'Member'}</strong> · shown as “{item.display_name || 'no name'}” · {formatDate(item.created_at)} · <StatusPill tone={testimonialTone[item.status]}>{testimonialLabel[item.status] || item.status}</StatusPill> · {item.publish_consent ? 'publication consent given' : 'private — not for publication'}</div>
              <p className="admin-wrap">{item.body}</p>
              {item.status !== 'withdrawn' && (
                <div className="card-actions">
                  {item.publish_consent && item.status !== 'approved' && <button className="member-button" type="button" onClick={() => setConfirm({ item, status: 'approved' })}>Publish…</button>}
                  {item.status !== 'declined' && <button className="member-button secondary" type="button" onClick={() => setConfirm({ item, status: 'declined' })}>{item.status === 'approved' ? 'Unpublish…' : 'Do not publish…'}</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
      {confirm && (
        <ConfirmDialog title={confirm.status === 'approved' ? 'Publish this testimonial?' : 'Keep this testimonial private?'} confirmLabel={confirm.status === 'approved' ? 'Publish' : 'Confirm'} busy={busy} onCancel={() => setConfirm(null)} onConfirm={decide}>
          <p>{confirm.status === 'approved' ? `It appears publicly on the challenge page as “${confirm.item.display_name || 'no name'}”.` : 'It is removed from (or kept off) the public challenge page. The member’s text is kept.'}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function Stat({ label, value, detail, onClick }) {
  const body = <><strong>{value ?? 0}</strong><span>{label}</span>{detail && <small>{detail}</small>}</>;
  return onClick ? <button type="button" className="bc-admin-stat is-link" onClick={onClick}>{body}</button> : <div className="bc-admin-stat">{body}</div>;
}

const milestoneNames = { baseline: 'Baseline (Day 1)', week1: 'Week 1 check-in', week2: 'Week 2 check-in', week3: 'Week 3 check-in', week4: 'Week 4 check-in', final: 'Final assessment' };

/**
 * Barcode Challenge figures split across the sidebar sections. Each view
 * reads the same server totals, so the numbers always agree. Rates only
 * count participants whose window has opened.
 */
export default function AdminBarcodeChallenge({ view = 'overview', onNavigate }) {
  const { data, error, loading, loadedAt, reload } = useAdminData('/api/admin/barcode-challenge');
  if (loading && !data) return <BrandLoader label="Loading Barcode Challenge figures…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const { totals, rates, milestones, weekly, wellbeing, finalSummary, minGroupSize, finalResponses } = data;
  const go = (next) => onNavigate?.(next);
  const head = (title, text) => (
    <div className="admin-page-head">
      <div><h2>{title}</h2>{text && <p className="dashboard-note">{text}</p>}</div>
      <div className="admin-page-head__actions">
        <span className="settings-note">Updated {loadedAt ? formatDateTime(loadedAt) : '—'}</span>
        <button className="member-button secondary" type="button" onClick={reload} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
    </div>
  );
  const exportNote = (
    <>
      <p><a className="member-button secondary" href="/api/admin/barcode-challenge?export=csv" download>Export aggregated figures (CSV)</a></p>
      <p className="settings-note">The export uses the same figures as these pages. It contains only aggregated counts and averages, with groups under {minGroupSize} withheld — no names, emails or individual answers. Every view and export is recorded in the activity history.</p>
    </>
  );

  if (view === 'participation') {
    return (
      <section className="profile-panel">
        {head('Participation and registrations', 'Each member is counted once, by their current challenge status.')}
        <div className="admin-overview-grid bc-admin-grid">
          <Stat label="Total registrations" value={totals.participants} detail={`${pct(rates.membersWhoJoined)} of ${totals.registeredMembers} registered members`} onClick={() => go({ tab: 'members', filter: 'challenge_any' })} />
          <Stat label="Awaiting a start date" value={totals.awaitingStartDate} />
          <Stat label="Chosen a later start date" value={totals.laterStartDate} />
          <Stat label="Active now" value={totals.activeNow} />
          <Stat label="Completed" value={totals.completed} />
          <Stat label="Withdrawn" value={totals.withdrawn} />
        </div>
        <WeeklyChart weeks={weekly} />
        <p className="settings-note">Percentages exclude withdrawn participants where noted. Started = {totals.started} of {totals.notWithdrawn} participants who have not withdrawn ({pct(rates.joinedWhoStarted)}).</p>
        {exportNote}
      </section>
    );
  }

  if (view === 'guide') {
    return (
      <section className="profile-panel">
        {head('Guide activity', 'Repeat downloads are counted as activity, never as extra participants.')}
        <div className="admin-overview-grid bc-admin-grid">
          <Stat label="Unique members who downloaded the guide" value={totals.uniqueDownloadUsers} />
          <Stat label="Unique members who viewed it in the browser" value={totals.uniqueViewUsers} />
          <Stat label="Unique members who downloaded or viewed" value={totals.uniqueDownloaders} />
          <Stat label="Total downloads (including repeats)" value={totals.downloads} />
          <Stat label="Total browser views (including repeats)" value={totals.views} />
          <Stat label="Participants who downloaded the guide" value={pct(rates.joinedWhoDownloaded)} detail={`of ${totals.participants} participants`} />
        </div>
        {exportNote}
      </section>
    );
  }

  if (view === 'checkins') {
    return (
      <section className="profile-panel">
        {head('Check-ins and completion', 'Each rate is out of the participants whose window for that step has opened. Open = window still open now; missed = window closed without a submission.')}
        <div className="admin-overview-grid bc-admin-grid">
          <Stat label="Baselines completed" value={totals.baselinesCompleted} detail={`${pct(rates.baseline)} of those due`} />
          <Stat label="Final assessments submitted" value={totals.finalAssessments} detail={`${pct(rates.finalAssessment)} of those due`} />
          <Stat label="Assessments open now (outstanding)" value={totals.outstandingAssessments} />
          <Stat label="Certificates downloaded" value={totals.certificateUsers} detail={`${totals.certificates} downloads in total`} />
          <Stat label="Completed (of those reaching Day 30)" value={pct(rates.completion)} detail={`${totals.reached30} reached Day 30`} />
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Step</th><th>Window opened</th><th>Completed</th><th>Open now</th><th>Missed</th><th>Rate</th></tr></thead>
            <tbody>{milestones.map((item) => <tr key={item.key}><td>{milestoneNames[item.key] || item.key}</td><td>{item.due}</td><td>{item.done}</td><td>{item.open}</td><td>{item.missed}</td><td>{pct(item.rate)}</td></tr>)}</tbody>
          </table>
        </div>
        {exportNote}
      </section>
    );
  }

  if (view === 'results') {
    return (
      <>
        <section className="profile-panel">
          {head('Results and feedback', `Self-reported and observational: these figures cannot show that the challenge caused any change. Groups smaller than ${minGroupSize} are withheld so no individual can be identified.`)}
          <h3>Wellbeing: baseline compared with a check-in from Day 21 onwards</h3>
          <p className="dashboard-note">Average scores out of 100 from the weighted wellbeing check-in (sleep 25%, mood 25%, energy and focus 20%, nutrition 20%, activity 10%), for participants who consented to progress tracking and answered both. Every eligible participant is included.</p>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Area</th><th>Responses</th><th>Baseline average</th><th>Later average</th></tr></thead>
              <tbody>{wellbeing.map((row) => <tr key={row.key}><td>{row.label}</td><td>{row.responses}</td><td>{row.baseline ?? `Withheld (under ${minGroupSize})`}</td><td>{row.day30 ?? `Withheld (under ${minGroupSize})`}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
        <section className="profile-panel">
          <h2>Final assessment answers</h2>
          <p className="dashboard-note">{finalResponses} final assessments submitted. Questions with fewer than {minGroupSize} answers are hidden, and any option chosen by fewer than {minGroupSize} people is shown as “&lt;{minGroupSize}”.</p>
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
          {exportNote}
        </section>
      </>
    );
  }

  return (
    <section className="profile-panel">
      {head('Barcode Challenge overview', 'Live figures from the database. Select a figure to see more detail.')}
      <div className="admin-overview-grid bc-admin-grid">
        <Stat label="Registrations" value={totals.participants} onClick={() => go({ tab: 'barcode_participation' })} />
        <Stat label="Active now" value={totals.activeNow} onClick={() => go({ tab: 'barcode_participation' })} />
        <Stat label="Completed" value={totals.completed} onClick={() => go({ tab: 'barcode_checkins' })} />
        <Stat label="Unique guide users" value={totals.uniqueDownloaders} onClick={() => go({ tab: 'barcode_guide' })} />
        <Stat label="Baselines completed" value={totals.baselinesCompleted} detail={`${pct(rates.baseline)} of those due`} onClick={() => go({ tab: 'barcode_checkins' })} />
        <Stat label="Assessments outstanding" value={totals.outstandingAssessments} onClick={() => go({ tab: 'barcode_checkins' })} />
        <Stat label="Final assessments" value={totals.finalAssessments} detail={`${pct(rates.finalAssessment)} of those due`} onClick={() => go({ tab: 'barcode_results' })} />
        <Stat label="Testimonials awaiting review" value={totals.testimonialsPending} onClick={() => go({ tab: 'testimonials', status: 'submitted' })} />
      </div>
      <WeeklyChart weeks={weekly} />
      {exportNote}
    </section>
  );
}
