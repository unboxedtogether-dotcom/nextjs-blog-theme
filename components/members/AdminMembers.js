import { useCallback, useEffect, useState } from 'react';
import MemberAvatarAdmin from './AdminAvatar';
import AdminVerificationReminder from './AdminVerificationReminder';
import BrandLoader from '../BrandLoader';
import { checkinStatusLabels, emailStatusLabels, emailStatusTone, reminderTemplates } from '../../utils/member-status.mjs';
import { ReminderDialog, StatusPill, formatDate, formatDay, readJson } from './AdminUi';
import { memberTypes } from '../../utils/member-types.mjs';

export const memberFilterOptions = [
  ['all', 'All members'],
  ['new_week', 'Joined in the last 7 days'],
  ['new_month', 'Joined in the last 30 days'],
  ['unverified', 'Email not verified'],
  ['awaiting_onboarding', 'Verified, welcome questionnaire not completed'],
  ['active', 'Active in the last 30 days'],
  ['inactive', 'No activity in the last 30 days'],
  ['checking_in', 'Checking in regularly'],
  ['welcome_completed', 'Welcome questionnaire completed'],
  ['welcome_outstanding', 'Welcome questionnaire not completed'],
  ['welcome_not_started', 'Welcome questionnaire not started'],
  ['welcome_in_progress', 'Welcome questionnaire in progress'],
  ['optional_completed', 'All 3 optional sections saved'],
  ['optional_partial', 'Some optional sections saved'],
  ['optional_none', 'No optional sections saved'],
  ['progress_tracking', 'Progress tracking turned on'],
  ['baseline_needed', 'Baseline not recorded'],
  ['has_checkins', 'Has submitted a weekly check-in'],
  ['checkin_completed', 'Checked in this week'],
  ['checkin_due', 'Check-in due'],
  ['checkin_overdue', 'Check-in overdue'],
  ['missed_multiple', 'Missed 2+ check-ins'],
  ['no_response', 'Not responded to a reminder'],
  ['can_remind_any', 'Can be sent a reminder now'],
  ['can_remind_welcome', 'Can receive welcome reminder'],
  ['can_remind_checkin', 'Can receive check-in reminder'],
  ['can_remind_baseline', 'Can receive onboarding reminder'],
  ['challenge_any', 'Barcode Challenge participants'],
  ['guide_users', 'Viewed or downloaded the challenge guide'],
  ['paid_subscription', 'Paid subscription (active, cancelling or past due)'],
  ['has_purchases', 'Has a confirmed purchase'],
  ['has_referrals', 'Has referred friends'],
  ['was_referred', 'Joined through a referral'],
  ['email_problem', 'Email failed or bounced'],
  ['reminders_paused', 'Reminder emails turned off'],
  // Older bookmark: onboarding is complete when the welcome questionnaire is.
  ['onboarded', 'Welcome questionnaire completed (onboarded)'],
];
const advancedOptions = [
  ['type', 'Membership type', [['', 'Any type'], ...Object.entries(memberTypes)]],
  ['subscription', 'Subscription', [['', 'Any'], ['active', 'Active'], ['cancelling', 'Cancelling at period end'], ['problem', 'Payment problem'], ['ended', 'Ended'], ['none', 'Never subscribed']]],
  ['challenge', 'Barcode Challenge', [['', 'Any'], ['any', 'Registered (any stage)'], ['registered', 'Awaiting a start date'], ['scheduled', 'Start date chosen'], ['active', 'Active now'], ['completed', 'Completed'], ['withdrawn', 'Withdrawn'], ['none', 'Not registered']]],
  ['guide', 'Challenge guide', [['', 'Any'], ['yes', 'Viewed or downloaded'], ['no', 'Not opened']]],
  ['verified', 'Email', [['', 'Any'], ['yes', 'Verified'], ['no', 'Not verified']]],
  ['welcome', 'Welcome questionnaire', [['', 'Any'], ['completed', 'Completed'], ['in_progress', 'In progress'], ['not_started', 'Not started']]],
  ['progress', 'Progress tracking', [['', 'Any'], ['tracking', 'Turned on'], ['off', 'Not turned on']]],
  ['referral', 'Referrals', [['', 'Any'], ['referred_others', 'Has referred others'], ['was_referred', 'Was referred']]],
  ['activity', 'Last activity', [['', 'Any time'], ['active_7', 'In the last 7 days'], ['active_30', 'In the last 30 days'], ['inactive_30', 'Over 30 days ago'], ['inactive_90', 'Over 90 days ago']]],
  ['reminder', 'Reminder eligibility', [['', 'Any'], ['any', 'Any reminder'], ['welcome', 'Welcome reminder'], ['checkin', 'Check-in reminder'], ['baseline', 'Onboarding reminder']]],
];
const challengeLabels = { none: 'Not registered', registered: 'Awaiting start date', scheduled: 'Start date chosen', active: 'Active', completed: 'Completed', withdrawn: 'Withdrawn' };
const challengeTone = { none: 'grey', registered: 'amber', scheduled: 'blue', active: 'blue', completed: 'green', withdrawn: 'grey' };
const subscriptionLabels = { none: 'No subscription', active: 'Active', cancelling: 'Cancelling', problem: 'Payment problem', ended: 'Ended' };
const subscriptionTone = { none: 'grey', active: 'green', cancelling: 'amber', problem: 'red', ended: 'grey' };
const sortOptions = [['joined_desc', 'Newest first'], ['joined_asc', 'Oldest first'], ['activity_desc', 'Recent activity'], ['last_checkin_desc', 'Latest check-in'], ['next_due_asc', 'Next due date'], ['name_asc', 'Name A–Z']];
const welcomeLabels = { completed: 'Completed', in_progress: 'In progress', not_started: 'Not started' };
const kindLabels = { welcome_reminder: 'Welcome reminder', checkin_reminder: 'Check-in reminder', baseline_reminder: 'Onboarding reminder', member_welcome: 'Welcome email', verification_reminder: 'Email verification reminder' };

export function WelcomeCell({ member }) {
  return (
    <>
      <StatusPill status={member.welcome_status}>{welcomeLabels[member.welcome_status]}</StatusPill>
      {member.welcome_completed_at && <small>{formatDate(member.welcome_completed_at)}</small>}
      {member.reminders?.welcome && member.welcome_status !== 'completed' && <small>Reminder {formatDate(member.reminders.welcome.at)}</small>}
    </>
  );
}

export function CheckinCell({ member }) {
  return (
    <>
      <StatusPill status={member.checkin_status}>{checkinStatusLabels[member.checkin_status]}</StatusPill>
      <small>{member.last_checkin_date ? `Last ${formatDay(member.last_checkin_date)}` : 'No check-ins yet'} · {member.checkins} done</small>
      {member.missed > 0 && <small>{member.missed} missed</small>}
    </>
  );
}

export function EmailCell({ member }) {
  if (member.email_suppressed) return <StatusPill tone="red">Suppressed</StatusPill>;
  if (!member.last_email) return <StatusPill tone="grey">None</StatusPill>;
  return <><StatusPill tone={emailStatusTone[member.last_email.status]}>{emailStatusLabels[member.last_email.status]}</StatusPill><small>{kindLabels[member.last_email.kind] || 'Email'} · {formatDate(member.last_email.at)}</small></>;
}

// Interactive member table. Search, filters, sorting and paging all happen
// on the server over every member, so totals are complete and only one page
// of member data reaches the browser.
export default function AdminMembers({ initialFilter = 'all', initialQuery = '', onOpenMember, onChanged }) {
  const [params, setParams] = useState({ q: initialQuery, filter: initialFilter, sort: 'joined_desc', page: 1, pageSize: 25 });
  const [advanced, setAdvanced] = useState({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [term, setTerm] = useState(initialQuery);
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [selected, setSelected] = useState(() => new Set());
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');

  const queryString = useCallback((extra = {}) => new URLSearchParams(Object.entries({ ...params, ...advanced, ...extra }).filter(([, value]) => value !== '' && value !== undefined).map(([key, value]) => [key, String(value)])), [params, advanced]);
  const load = useCallback(() => {
    fetch(`/api/admin/members?${queryString({ view: 'list' })}`)
      .then((response) => readJson(response, 'Members could not be loaded.'))
      .then((data) => setState({ loading: false, error: '', data }))
      .catch((error) => setState({ loading: false, error: error.message, data: null }));
  }, [queryString]);
  useEffect(() => { load(); }, [load]);
  const refresh = () => {
    setState((current) => ({ ...current, loading: true }));
    load();
  };

  const set = (key) => (event) => setParams((current) => ({ ...current, [key]: event.target.value, page: 1 }));
  const setExtra = (key) => (event) => { setAdvanced((current) => ({ ...current, [key]: event.target.value })); setParams((current) => ({ ...current, page: 1 })); };
  const toggle = (id) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const pageIds = state.data?.members.map((member) => member.id) || [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const selectedHere = pageIds.filter((id) => selected.has(id)).length;
  const togglePage = () => setSelected((current) => {
    const next = new Set(current);
    for (const id of pageIds) { if (allOnPage) next.delete(id); else next.add(id); }
    return next;
  });
  const selectMatching = async () => {
    setNotice('');
    try {
      const data = await readJson(await fetch(`/api/admin/members?${queryString({ view: 'ids', page: '', pageSize: '' })}`), 'The matching members could not be selected.');
      setSelected(new Set(data.ids));
      setNotice(data.capped ? `Selected the first 200 of ${data.total} matching members (the most a reminder can go to at once).` : `Selected all ${data.total} matching members.`);
    } catch (error) {
      setNotice(error.message);
    }
  };
  const openDialog = (type, ids) => setDialog({ type, members: [...ids] });
  const activeAdvanced = Object.values(advanced).filter(Boolean).length;
  const dateFilter = (key, label) => (
    <label className="admin-field">{label}<input className="wq-input" type="date" value={advanced[key] || ''} onChange={setExtra(key)} /></label>
  );

  return (
    <div className="admin-progress">
      <section className="profile-panel">
        <div className="admin-panel-head">
          <h2>All members{state.data ? <small> {state.data.total} {state.data.total === 1 ? 'match' : 'matches'} of {state.data.summary.members}</small> : null}</h2>
          <button className="member-button secondary" type="button" onClick={refresh} disabled={state.loading}>{state.loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
        <form className="admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setParams((current) => ({ ...current, q: term.trim(), page: 1 })); }}>
          <label className="sr-only" htmlFor="members-search">Search by name, email or member ID</label>
          <input id="members-search" className="wq-input" type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search by name, email or member ID" />
          <button className="member-button" type="submit">Search</button>
        </form>
        <div className="admin-search">
          <label className="admin-field">Show
            <select id="members-filter" className="wq-input" value={params.filter} onChange={set('filter')}>
              {memberFilterOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="admin-field">Sort
            <select id="members-sort" className="wq-input" value={params.sort} onChange={set('sort')}>
              {sortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button className="member-button secondary" type="button" aria-expanded={showAdvanced} aria-controls="members-advanced" onClick={() => setShowAdvanced((value) => !value)}>
            More filters{activeAdvanced ? ` (${activeAdvanced})` : ''}
          </button>
        </div>
        {showAdvanced && (
          <div id="members-advanced" className="admin-filter-grid">
            {advancedOptions.map(([key, label, options]) => (
              <label key={key} className="admin-field">{label}
                <select className="wq-input" value={advanced[key] || ''} onChange={setExtra(key)}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
              </label>
            ))}
            {dateFilter('joined_from', 'Joined on or after')}
            {dateFilter('joined_to', 'Joined on or before')}
            {activeAdvanced > 0 && <button className="text-button" type="button" onClick={() => setAdvanced({})}>Clear these filters</button>}
          </div>
        )}

        <div className="admin-bulk-bar" aria-live="polite">
          <strong>{selected.size} selected</strong>
          {selected.size > selectedHere && <span className="admin-bulk-bar__note">{selected.size - selectedHere} of them {selected.size - selectedHere === 1 ? 'is' : 'are'} on other pages or filters</span>}
          {Object.entries(reminderTemplates).map(([type, template]) => (
            <button key={type} className="member-button secondary" type="button" disabled={!selected.size} onClick={() => openDialog(type, selected)}>{template.label}…</button>
          ))}
          {state.data && state.data.total > pageIds.length && <button className="text-button inline" type="button" onClick={selectMatching}>Select all {state.data.total} matching</button>}
          {selected.size > 0 && <button className="text-button inline" type="button" onClick={() => setSelected(new Set())}>Clear selection</button>}
        </div>
        {notice && <p className="dashboard-note" role="status">{notice}</p>}

        {state.error && <p className="onboarding-error" role="alert">{state.error}</p>}
        {state.loading && !state.data ? <BrandLoader label="Loading members…" /> : state.data && (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table admin-members-table">
                <thead><tr>
                  <th><input type="checkbox" aria-label="Select every member on this page" checked={allOnPage} onChange={togglePage} /></th>
                  <th>Member</th><th>Joined</th><th>Welcome form</th><th>Weekly check-in</th><th>Challenge</th><th>Membership</th><th>Email status</th><th><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {state.data.members.map((member) => (
                    <tr key={member.id} className={selected.has(member.id) ? 'is-selected' : ''}>
                      <td><input type="checkbox" aria-label={`Select ${member.display_name || 'member'}`} checked={selected.has(member.id)} onChange={() => toggle(member.id)} /></td>
                      <td className="admin-table__member">
                        <div className="admin-member-cell">
                          <MemberAvatarAdmin id={member.id} name={member.display_name} hasPhoto={Boolean(member.avatar_updated_at)} />
                          <div>
                            <button className="text-button inline" type="button" onClick={() => onOpenMember(member.id)}>{member.display_name || 'Member'}</button>
                            <small>{member.email || 'No email on record'}</small>
                            {!member.email_verified && <StatusPill tone="grey">Not verified</StatusPill>}
                            {member.identity_missing && <StatusPill tone="red">No Identity account</StatusPill>}
                          </div>
                        </div>
                      </td>
                      <td>{formatDate(member.signed_up_at)}<small>Active {formatDate(member.last_activity_at)}</small></td>
                      <td><WelcomeCell member={member} /></td>
                      <td><CheckinCell member={member} />{member.next_due && <small>Next due {formatDay(member.next_due)}</small>}</td>
                      <td><StatusPill tone={challengeTone[member.challenge.status]}>{challengeLabels[member.challenge.status]}</StatusPill>{member.guide && <small>Guide: {member.guide.downloads} downloads, {member.guide.views} views</small>}</td>
                      <td>{memberTypes[member.member_type]}<small><StatusPill tone={subscriptionTone[member.subscription.state]}>{subscriptionLabels[member.subscription.state]}</StatusPill></small>{member.referrals > 0 && <small>{member.referrals} referred · {member.referrals_registered} registered</small>}</td>
                      <td><EmailCell member={member} /></td>
                      <td><div className="admin-table__actions">
                        <button className="text-button" type="button" onClick={() => onOpenMember(member.id)}>View member</button>
                        <AdminVerificationReminder member={member} live={state.data.live} emailDelivery={state.data.emailDelivery} compact onRequested={() => { refresh(); onChanged?.(); }} />
                        {member.can_remind.welcome && <button className="text-button" type="button" onClick={() => openDialog('welcome', [member.id])}>Send welcome reminder</button>}
                        {member.can_remind.checkin && <button className="text-button" type="button" onClick={() => openDialog('checkin', [member.id])}>Send check-in reminder</button>}
                        {member.can_remind.baseline && <button className="text-button" type="button" onClick={() => openDialog('baseline', [member.id])}>Send onboarding reminder</button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!state.data.members.length && <p className="admin-empty-state">No members match these filters.</p>}
            </div>
            <nav className="admin-pagination" aria-label="Member pages">
              <button className="member-button secondary" type="button" disabled={state.data.page <= 1 || state.loading} onClick={() => setParams((current) => ({ ...current, page: state.data.page - 1 }))}>Previous</button>
              <span>Page {state.data.page} of {state.data.pages}</span>
              <button className="member-button secondary" type="button" disabled={state.data.page >= state.data.pages || state.loading} onClick={() => setParams((current) => ({ ...current, page: state.data.page + 1 }))}>Next</button>
              <label>Per page <select className="wq-input" value={params.pageSize} onChange={set('pageSize')}>{[25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
            </nav>
          </>
        )}
      </section>
      {dialog && <ReminderDialog type={dialog.type} members={dialog.members} onClose={() => setDialog(null)} onSent={() => { refresh(); onChanged?.(); }} />}
    </div>
  );
}
