import { useEffect, useMemo, useState } from 'react';
import BrandLoader from '../BrandLoader';
import ProgressOverview, { formatDay } from '../progress/ProgressOverview';
import WelcomeStartingPoint from '../progress/WelcomeStartingPoint';
import { Change } from '../progress/ScoreChart';
import SubmissionVersions, { submissionStatus } from './SubmissionView';
import { scoreCategories, submissionTitle } from '../../utils/progress-checkin.mjs';
import { buildTimeline, weekLabel } from '../../utils/progress-timeline.mjs';
import { emailStatusLabels, emailStatusTone, reminderTemplates } from '../../utils/member-status.mjs';
import { Pager, ReminderDialog, StatusPill, useAdminData } from './AdminUi';

const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const readJson = async (response, fallback) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
};

function CompareWeeks({ weeks }) {
  const scored = weeks.filter((week) => week.status === 'complete' || week.status === 'incomplete');
  const [from, setFrom] = useState(() => scored[0]?.weekNumber ?? null);
  const [to, setTo] = useState(() => scored[scored.length - 1]?.weekNumber ?? null);
  if (scored.length < 2) return <p className="dashboard-note">Two or more check-ins are needed to compare weeks.</p>;
  const a = scored.find((week) => week.weekNumber === Number(from));
  const b = scored.find((week) => week.weekNumber === Number(to));
  const row = (label, first, second) => {
    const delta = first !== null && first !== undefined && second !== null && second !== undefined ? Math.round(second) - Math.round(first) : null;
    return <tr key={label}><th scope="row">{label}</th><td>{first === null || first === undefined ? '—' : Math.round(first)}</td><td>{second === null || second === undefined ? '—' : Math.round(second)}</td><td>{delta === null ? 'Not comparable' : <Change delta={delta} comparedWeek={a.weekNumber} compact />}</td></tr>;
  };
  return (
    <div className="compare-weeks">
      <div className="compare-weeks__pick">
        <label>From <select className="wq-input" value={from} onChange={(event) => setFrom(event.target.value)}>{scored.map((week) => <option key={week.weekNumber} value={week.weekNumber}>{weekLabel(week.weekNumber)}</option>)}</select></label>
        <label>To <select className="wq-input" value={to} onChange={(event) => setTo(event.target.value)}>{scored.map((week) => <option key={week.weekNumber} value={week.weekNumber}>{weekLabel(week.weekNumber)}</option>)}</select></label>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Score</th><th>{weekLabel(a.weekNumber)}</th><th>{weekLabel(b.weekNumber)}</th><th>Change</th></tr></thead>
          <tbody>
            {row('Overall', a.status === 'complete' ? a.overall : null, b.status === 'complete' ? b.overall : null)}
            {scoreCategories.map((category) => row(category.fullLabel, a.categories?.[category.key]?.score, b.categories?.[category.key]?.score))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PrivateNoteForm({ onSave }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState({ saving: false, error: '' });
  return (
    <form className="note-form" onSubmit={async (event) => {
      event.preventDefault();
      setStatus({ saving: true, error: '' });
      try { await onSave(text); setText(''); setStatus({ saving: false, error: '' }); } catch (error) { setStatus({ saving: false, error: error.message }); }
    }}>
      <textarea className="wq-input wq-textarea" value={text} maxLength={2000} onChange={(event) => setText(event.target.value)} aria-label="Private progress note" placeholder="Private note (only visible to the team)" />
      {status.error && <p className="onboarding-error" role="alert">{status.error}</p>}
      <button className="member-button secondary" type="submit" disabled={status.saving || !text.trim()}>{status.saving ? 'Saving…' : 'Add private note'}</button>
    </form>
  );
}

export function MemberProgress({ id, onClose }) {
  const [state, setState] = useState({ loading: true, error: '', member: null });
  const [submission, setSubmission] = useState(null);
  useEffect(() => {
    fetch(`/api/admin/progress?member=${encodeURIComponent(id)}`)
      .then((response) => readJson(response, 'This member could not be loaded.'))
      .then((data) => setState({ loading: false, error: '', member: data.member }))
      .catch((error) => setState({ loading: false, error: error.message, member: null }));
  }, [id]);
  const timeline = useMemo(() => (state.member ? buildTimeline(state.member.entries, state.member.currentWeek.number) : null), [state.member]);

  const addNote = async (submissionId, body) => {
    const data = await readJson(await fetch('/api/admin/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'note', member: id, submissionId, body }) }), 'The note could not be saved.');
    setState((current) => ({ ...current, member: data.member }));
  };
  const openSubmission = async (submissionId) => {
    setSubmission({ loading: true });
    try {
      const detail = await readJson(await fetch(`/api/admin/progress?member=${encodeURIComponent(id)}&submission=${encodeURIComponent(submissionId)}`), 'That record could not be loaded.');
      setSubmission({ detail });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setSubmission({ error: error.message });
    }
  };

  if (state.loading) return <BrandLoader label="Loading progress…" />;
  if (state.error) return <p className="onboarding-error" role="alert">{state.error}</p>;
  const { profile, consent, baseline, submissions, generalNotes } = state.member;
  if (submission?.detail) return <SubmissionVersions detail={submission.detail} onClose={() => setSubmission(null)} />;

  const missed = timeline.weeks.filter((week) => week.status === 'missed').map((week) => week.weekNumber);
  const incomplete = timeline.weeks.filter((week) => week.status === 'incomplete').map((week) => week.weekNumber);

  return (
    <div className="admin-progress">
      <section className="profile-panel">
        <button className="text-button" type="button" onClick={onClose}>← Back to all members</button>
        <h2>{profile.display_name}</h2>
        <dl className="submission-meta">
          <div><dt>Email</dt><dd>{profile.email || '—'}</dd></div>
          <div><dt>Signed up</dt><dd>{formatDate(profile.signed_up_at)}</dd></div>
          <div><dt>Membership</dt><dd>{profile.membership_status} since {formatDate(profile.membership_started_at)}</dd></div>
          <div><dt>Progress tracking consent</dt><dd>{consent.given ? `Given ${formatDate(consent.givenAt)}` : 'Not given'}</dd></div>
          <div><dt>Baseline</dt><dd>{baseline ? formatDay(baseline.date) : 'Not completed'}</dd></div>
          <div><dt>Welcome questionnaire baseline date</dt><dd>{state.member.welcomeStartingPoint?.date ? formatDay(state.member.welcomeStartingPoint.date) : '—'}</dd></div>
          <div><dt>Missed weeks</dt><dd>{missed.length ? missed.map(weekLabel).join(', ') : 'None'}</dd></div>
          <div><dt>Incomplete check-ins</dt><dd>{incomplete.length ? incomplete.map(weekLabel).join(', ') : 'None'}</dd></div>
        </dl>
        <div className="card-actions">
          <a className="member-button" href={`/api/admin/progress?member=${encodeURIComponent(id)}&export=pdf`}>Download progress report (PDF)</a>
        </div>
        {submission?.error && <p className="onboarding-error" role="alert">{submission.error}</p>}
      </section>

      {timeline.weeks.length > 0 && (
        <>
          <ProgressOverview entries={state.member.entries} currentWeekNumber={state.member.currentWeek.number} mode="admin" onAddNote={addNote} onOpenSubmission={openSubmission} />
          <section className="profile-panel">
            <h2>Compare two weeks</h2>
            <CompareWeeks weeks={timeline.weeks} />
          </section>
        </>
      )}

      {!timeline.weeks.length && <section className="profile-panel"><h2>No progress check-ins yet</h2><p>This member has not completed the baseline assessment, so there are no weekly scores. Their welcome questionnaire starting point is shown below when they have filled it in.</p></section>}
      <WelcomeStartingPoint point={state.member.welcomeStartingPoint} mode="admin" />

      <section className="profile-panel">
        <h2>General private notes</h2>
        {generalNotes.filter((note) => note.authorRole === 'admin').map((note) => <p key={note.id} className="note-item is-private">{note.body} <small>{formatDate(note.createdAt)}</small></p>)}
        <PrivateNoteForm onSave={(text) => addNote(null, text)} />
      </section>

      <section className="profile-panel">
        <h2>Every submitted form</h2>
        {submissions.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Form</th><th>Dated</th><th>Submitted</th><th>Status</th><th>Score</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {submissions.map((row) => (
                  <tr key={row.id}>
                    <td>{submissionTitle(row)}</td><td>{row.entry_date ? formatDay(row.entry_date) : '—'}</td><td>{formatDate(row.submitted_at)}</td><td>{submissionStatus(row)}</td>
                    <td>{row.overall_score === null ? '—' : `${Math.round(row.overall_score)}/100`}</td>
                    <td><button className="text-button" type="button" onClick={() => openSubmission(row.id)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>No forms submitted yet.</p>}
      </section>
    </div>
  );
}

function ReminderCell({ member }) {
  const last = [['checkin', member.reminders?.checkin], ['welcome', member.reminders?.welcome], ['baseline', member.reminders?.baseline]]
    .filter(([, reminder]) => reminder)
    .sort((a, b) => new Date(b[1].at) - new Date(a[1].at))[0];
  if (!last) return '—';
  const [kind, reminder] = last;
  return <><StatusPill tone={emailStatusTone[reminder.status]}>{emailStatusLabels[reminder.status] || reminder.status}</StatusPill><small>{reminderTemplates[kind].label} · {formatDate(reminder.at)}</small></>;
}

// Every weekly check-in ever submitted (each counted once, even if corrected).
function CheckinSubmissions({ onOpenMember, onBack }) {
  const [filters, setFilters] = useState({ page: 1, q: '' });
  const [term, setTerm] = useState('');
  const { data, loading, error } = useAdminData(`/api/admin/progress?view=submissions&page=${filters.page}&q=${encodeURIComponent(filters.q)}`);
  if (loading && !data) return <BrandLoader label="Loading check-in history…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  return (
    <section className="profile-panel">
      <button className="text-button" type="button" onClick={onBack}>← Back to member progress</button>
      <h2>Weekly check-in submissions (all time)</h2>
      <p className="dashboard-note"><strong>{data.totals.submissions}</strong> check-ins submitted by <strong>{data.totals.members}</strong> {data.totals.members === 1 ? 'member' : 'members'}. A corrected check-in is counted once. No answers or scores are shown here.</p>
      <form className="admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setFilters({ page: 1, q: term.trim() }); }}>
        <label className="sr-only" htmlFor="checkin-search">Search by member</label>
        <input id="checkin-search" className="wq-input" type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search by member name or email" />
        <button className="member-button" type="submit">Search</button>
      </form>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Member</th><th>Week</th><th>Dated</th><th>Submitted</th><th>Corrections</th></tr></thead>
          <tbody>{data.submissions.map((row) => (
            <tr key={row.id}>
              <td><button className="text-button inline" type="button" onClick={() => onOpenMember(row.user_id)}>{row.display_name || 'Member'}</button></td>
              <td>{weekLabel(row.reporting_week_number)}</td>
              <td>{formatDay(row.dated)}</td>
              <td>{formatDate(row.submitted_at)}</td>
              <td>{row.corrections || '—'}</td>
            </tr>
          ))}</tbody>
        </table>
        {!data.submissions.length && <p className="admin-empty-state">No check-ins have been submitted yet.</p>}
      </div>
      <Pager page={data.page} pages={data.pages} total={data.total} noun="check-ins" busy={loading} onPage={(page) => setFilters((old) => ({ ...old, page }))} />
    </section>
  );
}

const progressFilters = [['all', 'All members'], ['progress_tracking', 'Progress tracking on'], ['baseline_needed', 'Baseline not recorded'], ['checkin_completed', 'Checked in this week'], ['checkin_due', 'Check-in due'], ['checkin_overdue', 'Check-in overdue'], ['missed_multiple', 'Missed 2+ check-ins'], ['has_checkins', 'Has submitted a check-in']];

// Member progress analysis for allowlisted admins. Member counts live on the
// dashboard; reminders use the same preview-and-confirm window as the member
// list. Every search, view, note and export is recorded by the server.
export default function AdminProgress({ initialView = '', initialFilter = 'progress_tracking', onOpenMember, onChanged }) {
  const [view, setView] = useState(initialView === 'submissions' ? 'submissions' : 'list');
  const [term, setTerm] = useState('');
  const [params, setParams] = useState({ q: '', filter: progressFilters.some(([key]) => key === initialFilter) ? initialFilter : 'progress_tracking', page: 1 });
  const [selected, setSelected] = useState('');
  const [dialog, setDialog] = useState(null);
  const query = new URLSearchParams({ q: params.q, filter: params.filter, page: String(params.page) });
  const { data, loading, error, reload } = useAdminData(view === 'list' && !selected ? `/api/admin/progress?${query}` : null);

  if (selected) return <MemberProgress id={selected} onClose={() => setSelected('')} />;
  if (view === 'submissions') return <CheckinSubmissions onOpenMember={onOpenMember || setSelected} onBack={() => setView('list')} />;

  return (
    <div className="admin-progress">
      <section className="profile-panel">
        <div className="admin-panel-head">
          <h2>Member progress{data ? <small> {data.total} {data.total === 1 ? 'member' : 'members'}</small> : null}</h2>
          <div className="card-actions">
            <button className="member-button secondary" type="button" onClick={() => setView('submissions')}>All check-in submissions</button>
            <button className="member-button secondary" type="button" onClick={reload} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
          </div>
        </div>
        <p className="dashboard-note">Weekly progress scores, missed weeks and reminders for members using progress tracking. “Missed” means a past week since the member’s baseline with no check-in; the current week is never counted as missed. Overall member figures are on the Team Dashboard.</p>
        <div className="admin-search">
          <label className="admin-field">Show
            <select className="wq-input" value={params.filter} onChange={(event) => setParams((old) => ({ ...old, filter: event.target.value, page: 1 }))}>
              {progressFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <form className="admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setParams((old) => ({ ...old, q: term.trim(), page: 1 })); }}>
          <label className="sr-only" htmlFor="member-search">Search members by name or email</label>
          <input id="member-search" className="wq-input" type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search by name or email" />
          <button className="member-button" type="submit">Search</button>
        </form>
        {error && <p className="onboarding-error" role="alert">{error}</p>}
        {!data ? <BrandLoader label="Loading members…" /> : (
          <>
            {!data.emailDelivery && <p className="dashboard-note">Email delivery is not configured yet, so reminders are queued and only sent once it is.</p>}
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Member</th><th>Baseline</th><th>Check-ins</th><th>Missed</th><th>Latest score</th><th>Last check-in</th><th>Last reminder</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {data.members.map((member) => (
                    <tr key={member.id}>
                      <td className="admin-table__member">{member.display_name || 'Member'}<small>{member.email || 'No email on record'}</small></td>
                      <td>{member.baseline_date ? formatDay(member.baseline_date) : 'Not recorded'}</td>
                      <td>{member.checkins}{member.checked_in_this_week && <small>Done this week</small>}</td>
                      <td>{member.missed ?? '—'}</td>
                      <td>{member.latest_score === null ? '—' : `${Math.round(member.latest_score)}/100`}</td>
                      <td>{member.last_checkin_date ? formatDay(member.last_checkin_date) : '—'}</td>
                      <td><ReminderCell member={member} /></td>
                      <td><div className="admin-table__actions">
                        <button className="text-button" type="button" onClick={() => setSelected(member.id)}>Open progress</button>
                        {onOpenMember && <button className="text-button" type="button" onClick={() => onOpenMember(member.id)}>Member record</button>}
                        {member.can_remind?.checkin && <button className="text-button" type="button" onClick={() => setDialog({ type: 'checkin', members: [member.id] })}>Remind check-in…</button>}
                        {member.can_remind?.baseline && <button className="text-button" type="button" onClick={() => setDialog({ type: 'baseline', members: [member.id] })}>Remind baseline…</button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.members.length && <p className="admin-empty-state">No members match.</p>}
            </div>
            <Pager page={data.page} pages={data.pages} total={data.total} noun="members" busy={loading} onPage={(page) => setParams((old) => ({ ...old, page }))} />
          </>
        )}
      </section>
      {dialog && <ReminderDialog type={dialog.type} members={dialog.members} onClose={() => setDialog(null)} onSent={() => { reload(); onChanged?.(); }} />}
    </div>
  );
}
