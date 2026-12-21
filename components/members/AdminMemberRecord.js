import { useCallback, useEffect, useState } from 'react';
import BrandLoader from '../BrandLoader';
import MemberDetail from './AdminQuestionnaireDetail';
import { MemberProgress } from './AdminProgress';
import SubmissionVersions, { submissionStatus } from './SubmissionView';
import { CheckinCell, EmailCell, WelcomeCell } from './AdminMembers';
import { ConfirmDialog, ReminderDialog, SaveStatus, StatusPill, formatDate, formatDateTime, formatDay, postJson, readJson } from './AdminUi';
import AdminAvatar from './AdminAvatar';
import { memberTypes } from '../../utils/member-types.mjs';
import { formatMoney } from '../../utils/money.mjs';
import { milestoneStates, progressSummary, statusLabels as challengeStatusLabels, ukToday } from '../../utils/barcode-challenge/schedule.mjs';
import { submissionTitle } from '../../utils/progress-checkin.mjs';
import { weekLabel } from '../../utils/progress-timeline.mjs';
import {
  emailStatusLabels, emailStatusTone, referralStage, referralStageLabels, referralStageTone, reminderTemplates,
} from '../../utils/member-status.mjs';

const kindLabels = { welcome_reminder: 'Welcome form reminder', checkin_reminder: 'Weekly check-in reminder', baseline_reminder: 'Onboarding reminder', member_welcome: 'Welcome email', verification_reminder: 'Email verification reminder' };
const consentLabel = (entry) => (entry ? `${entry.action === 'given' ? 'Given' : 'Withdrawn'} ${formatDate(entry.at)}` : 'Not given');
const weekTone = { complete: 'green', incomplete: 'amber', missed: 'red', due: 'amber' };
const weekText = { complete: 'Completed', incomplete: 'Incomplete (not scored)', missed: 'Missed', due: 'Due' };
const signed = (value) => (value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${Math.round(value)}`);

function EmailHistory({ id }) {
  const [state, setState] = useState({ loading: true, error: '', events: [] });
  useEffect(() => {
    fetch(`/api/admin/emails?email=${encodeURIComponent(id)}`)
      .then((response) => readJson(response, 'The history could not be loaded.'))
      .then((data) => setState({ loading: false, error: '', events: data.events }))
      .catch((error) => setState({ loading: false, error: error.message, events: [] }));
  }, [id]);
  if (state.loading) return <small>Loading…</small>;
  if (state.error) return <small className="onboarding-error">{state.error}</small>;
  return <ul className="admin-history">{state.events.map((event, index) => <li key={index}>{formatDateTime(event.occurred_at)} — {event.event_type}{event.detail ? ` · ${event.detail}` : ''}</li>)}</ul>;
}

// One member's full admin record. Questionnaire answers are not part of
// this page: "View form" opens them through the separate, logged views.
const sourceLabels = { free: 'Free resource', purchase: 'Purchased', complimentary: 'Complimentary access', membership: 'Included with membership', course: 'Course access' };
const orderTone = { paid: 'green', pending: 'amber', failed: 'red', expired: 'grey', refunded: 'grey', partially_refunded: 'amber', disputed: 'red' };
const subTone = { active: 'green', trialing: 'blue', past_due: 'red', unpaid: 'red', canceled: 'grey', incomplete: 'amber', incomplete_expired: 'grey', paused: 'grey', expired: 'grey' };
const milestoneTone = { done: 'green', due: 'amber', missed: 'red', upcoming: 'grey' };
const milestoneText = { done: 'Completed', due: 'Open now', missed: 'Missed', upcoming: 'Upcoming' };

function Section({ title, summary, open = false, children }) {
  return (
    <details className="profile-panel admin-details" open={open}>
      <summary><h2>{title}</h2>{summary && <span>{summary}</span>}</summary>
      <div className="admin-details__body">{children}</div>
    </details>
  );
}

function NoteForm({ memberId, onSaved }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState(null);
  return (
    <form className="note-form" onSubmit={async (event) => {
      event.preventDefault();
      setStatus({ text: 'Saving…', tone: 'blue' });
      try {
        await readJson(await postJson('/api/admin/progress', { action: 'note', member: memberId, submissionId: null, body: text }), 'The note could not be saved.');
        setText('');
        setStatus({ text: 'Private note saved.', tone: 'green' });
        onSaved();
      } catch (error) { setStatus({ text: error.message, tone: 'red' }); }
    }}>
      <label className="sr-only" htmlFor="private-note">Private note</label>
      <textarea id="private-note" className="wq-input wq-textarea" value={text} maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder="Private note (only visible to the team, never to the member)" />
      <button className="member-button secondary" type="submit" disabled={!text.trim() || status?.text === 'Saving…'}>Add private note</button>
      <SaveStatus status={status} />
    </form>
  );
}

export default function AdminMemberRecord({ id, onClose, onName, onNavigate, onChanged }) {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [view, setView] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [openEmail, setOpenEmail] = useState('');
  const [confirmVerification, setConfirmVerification] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState(null);

  const load = useCallback(() => {
    fetch(`/api/admin/members?member=${encodeURIComponent(id)}`)
      .then((response) => readJson(response, 'This member could not be loaded.'))
      .then((data) => { setState({ loading: false, error: '', data }); onName?.(data.member.display_name || 'Member'); })
      .catch((error) => setState({ loading: false, error: error.message, data: null }));
  }, [id, onName]);
  useEffect(load, [load]);

  const sendVerificationReminder = async () => {
    setVerificationBusy(true);
    setVerificationStatus(null);
    try {
      const { status } = await readJson(await postJson('/api/admin/members', { action: 'send_verification_reminder', member: id }), 'The reminder could not be requested.');
      const results = {
        sent: { text: 'Verification reminder accepted by the email provider.', tone: 'green' },
        queued: { text: 'Verification reminder queued. It has not been confirmed as sent.' },
        cancelled: { text: 'The reminder was cancelled and no email was sent.', tone: 'red' },
        failed: { text: 'The reminder could not be sent. See Emails & reminders for details.', tone: 'red' },
      };
      setVerificationStatus(results[status] || results.queued);
      load();
      onChanged?.();
    } catch (error) {
      setVerificationStatus({ text: error.message, tone: 'red' });
    } finally {
      setVerificationBusy(false);
      setConfirmVerification(false);
    }
  };

  const openSubmission = async (submissionId) => {
    setView({ type: 'submission', loading: true });
    try {
      const detail = await readJson(await fetch(`/api/admin/progress?member=${encodeURIComponent(id)}&submission=${encodeURIComponent(submissionId)}`), 'That form could not be loaded.');
      setView({ type: 'submission', detail });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setView({ type: 'error', error: error.message });
    }
  };

  if (view?.type === 'welcome') return <MemberDetail id={id} onClose={() => setView(null)} />;
  if (view?.type === 'progress') return <MemberProgress id={id} onClose={() => setView(null)} />;
  if (view?.type === 'submission' && view.detail) return <SubmissionVersions detail={view.detail} onClose={() => setView(null)} />;
  if (state.loading) return <BrandLoader label="Loading member record…" />;
  if (state.error) return <div className="admin-progress"><section className="profile-panel"><button className="text-button" type="button" onClick={onClose}>← Back to members</button><p className="onboarding-error" role="alert">{state.error}</p></section></div>;

  const { member, submissions, consent, optionalSections, emails, referrals, referredBy, progress, timeline, emailDelivery, verificationReminderEligible, library, orders, subscriptions, challenge, notes, messages, live } = state.data;
  const today = ukToday();
  const checkinDates = submissions.filter((row) => row.form_type === 'weekly_checkin' && row.revision_number === 0).map((row) => row.entry_date || String(row.submitted_at).slice(0, 10));
  const challengeState = challenge ? progressSummary(challenge, today) : null;
  const challengeMilestones = challenge?.start_date && challenge.status !== 'withdrawn' ? milestoneStates(challenge.start_date, today, { baselineDone: Boolean(progress.baseline), checkinDates, finalDone: Boolean(challenge.final_assessment_at) }) : [];
  const stripeBase = `https://dashboard.stripe.com/${live ? '' : 'test/'}`;

  const roots = submissions.filter((row) => row.revision_number === 0);
  const versions = (row) => submissions.filter((item) => item.root_id === row.id).length;
  const forms = [
    { key: 'welcome_details', name: 'Welcome questionnaire (required)', requested: member.signed_up_at, status: member.welcome_status, root: roots.find((row) => row.form_type === 'welcome_details') },
    ...[['welcome_food', 'Optional: food and drink', 2], ['welcome_everyday', 'Optional: everyday life', 3], ['welcome_health', 'Optional: health and wellbeing', 4]].map(([key, name, page]) => ({
      key, name, optional: true, root: roots.find((row) => row.form_type === key),
      status: !optionalSections ? 'not_applicable' : optionalSections[page] ? 'completed' : 'not_started',
    })),
    { key: 'baseline_wellbeing', name: 'Progress baseline', status: progress.baseline ? 'completed' : progress.consent.given ? 'baseline_needed' : 'not_applicable', root: roots.find((row) => row.form_type === 'baseline_wellbeing') },
  ];
  const statusText = { completed: 'Completed', in_progress: 'In progress', not_started: 'Not started', not_applicable: 'Not applicable', baseline_needed: 'Not recorded yet' };

  return (
    <div className="admin-progress admin-record">
      <section className="profile-panel">
        <button className="text-button" type="button" onClick={onClose}>← Back to all members</button>
        <div className="admin-record__head">
          <AdminAvatar id={member.id} name={member.display_name} hasPhoto={Boolean(member.avatar_updated_at)} size="md" />
          <div>
            <h2>{member.display_name || 'Member'}</h2>
            <p className="admin-wrap">{member.email || 'No email on record'} · Member ID <code>{member.id}</code></p>
          </div>
          <button className="member-button secondary" type="button" onClick={load}>Refresh</button>
        </div>
        <h3>Member overview</h3>
        <dl className="submission-meta">
          <div><dt>Date joined</dt><dd>{formatDate(member.signed_up_at)}</dd></div>
          <div><dt>Account status</dt><dd>{member.email_verified ? <StatusPill tone="green">Email verified{member.email_verified_at ? ` ${formatDate(member.email_verified_at)}` : ''}</StatusPill> : <StatusPill tone="amber">Email not verified</StatusPill>} {member.identity_missing && <StatusPill tone="red">No Identity account</StatusPill>} <StatusPill tone={member.membership_status === 'active' ? 'blue' : 'grey'}>{`Membership ${member.membership_status}`}</StatusPill></dd></div>
          <div><dt>Membership type (profile label)</dt><dd>{memberTypes[member.member_type]}</dd></div>
          <div><dt>Paid subscription (Stripe)</dt><dd>{member.subscription.state === 'none' ? 'None' : `${member.subscription.plan} · ${member.subscription.status}${member.subscription.cancel_at_period_end ? ' · cancels at period end' : ''}`}</dd></div>
          <div><dt>Last recorded activity</dt><dd>{formatDateTime(member.last_activity_at)}{member.active ? ' · active in the last 30 days' : ''}</dd></div>
          <div><dt>Marketing emails</dt><dd>{member.marketing_consent ? 'Opted in' : 'Not opted in'}</dd></div>
          <div><dt>Reminder emails</dt><dd>{member.reminders_paused ? <StatusPill tone="grey">Turned off by member</StatusPill> : 'On'}{member.email_suppressed && <> <StatusPill tone="red">Address suppressed</StatusPill></>}</dd></div>
          <div><dt>Messages</dt><dd>{messages ? `${messages.total} sent · ${messages.unread} unread${messages.support ? ` · ${messages.support} support ${messages.support === 1 ? 'request' : 'requests'}` : ''}` : '—'}</dd></div>
          {referredBy && <div><dt>Referred by</dt><dd>{referredBy.referrer_name || 'A member'} ({referredBy.attributed_by === 'token' ? 'invitation link' : 'matching email'})</dd></div>}
        </dl>
        {verificationReminderEligible && (
          <div>
            <p className="settings-note">A verification reminder explains how to request a fresh link. It does not verify the account or resend the original link.</p>
            <button className="member-button secondary" type="button" disabled={!live || !emailDelivery || member.email_suppressed || verificationBusy} onClick={() => setConfirmVerification(true)}>Send verification reminder</button>
            {!live && <p className="settings-note">Verification reminders can only be sent from the live site.</p>}
            {confirmVerification && <ConfirmDialog title="Send verification reminder?" confirmLabel="Send reminder" busy={verificationBusy} onConfirm={sendVerificationReminder} onCancel={() => setConfirmVerification(false)}>
              <p>Send instructions to the member’s current account email. This does not send a verification link.</p>
            </ConfirmDialog>}
          </div>
        )}
        <SaveStatus status={verificationStatus} />
        <div className="card-actions">
          {Object.entries(reminderTemplates).map(([type, template]) => (
            <button key={type} className="member-button secondary" type="button" disabled={!member.can_remind[type]} title={member.remind_reasons[type] || ''} onClick={() => setDialog({ type, members: [id] })}>
              {member.reminders[type] ? 'Resend' : 'Send'} {template.label.toLowerCase()}
            </button>
          ))}
        </div>
        <ul className="admin-history">
          {Object.entries(reminderTemplates).filter(([type]) => !member.can_remind[type]).map(([type, template]) => <li key={type}><small>{template.label}: {member.remind_reasons[type]}</small></li>)}
        </ul>
        {!emailDelivery && <p className="dashboard-note">Email delivery is not configured, so reminders are queued and not sent.</p>}
        {view?.type === 'error' && <p className="onboarding-error" role="alert">{view.error}</p>}
      </section>

      <Section title="Forms &amp; questionnaires" summary={`Welcome: ${statusText[member.welcome_status] || member.welcome_status} · optional sections: ${member.optional_progress === 'all' ? 'all saved' : member.optional_progress === 'partial' ? 'some saved' : member.optional_progress === 'none' ? 'none saved' : 'not applicable'}`} open>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Form</th><th>Requested</th><th>Due</th><th>Completed</th><th>Status</th><th>Versions</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {forms.map((form) => (
                <tr key={form.key}>
                  <td>{form.name}</td>
                  <td>{form.requested ? formatDate(form.requested) : '—'}</td>
                  <td>{form.optional ? 'Optional' : '—'}</td>
                  <td>{form.root ? formatDate(form.root.submitted_at) : '—'}</td>
                  <td><StatusPill status={form.status}>{statusText[form.status]}</StatusPill></td>
                  <td>{form.root ? versions(form.root) : 0}</td>
                  <td><div className="admin-table__actions">
                    {form.root && form.key.startsWith('welcome_') && <button className="text-button" type="button" onClick={() => setView({ type: 'welcome' })}>View form</button>}
                    {form.root && <button className="text-button" type="button" onClick={() => openSubmission(form.root.id)}>View submissions</button>}
                  </div></td>
                </tr>
              ))}
              <tr>
                <td>Weekly check-ins</td>
                <td>{progress.baseline ? `Weekly from ${formatDay(progress.baseline.weekStart)}` : '—'}</td>
                <td>{member.next_due ? formatDay(member.next_due) : '—'}</td>
                <td>{member.last_checkin_date ? formatDay(member.last_checkin_date) : '—'}</td>
                <td><CheckinCell member={member} /></td>
                <td>{member.checkins}</td>
                <td><button className="text-button" type="button" onClick={() => setView({ type: 'progress' })}>View progress</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="settings-note">Only the first welcome page is required. Optional sections are never marked overdue. Health answers are only held where the member gave explicit consent, and every form view is recorded.</p>
      </Section>

      <Section title="Weekly progress" summary={progress.baseline ? `${member.checkins} check-ins · next due ${member.next_due ? formatDay(member.next_due) : '—'}` : 'No baseline yet'}>
        {progress.baseline ? (
          <>
            <dl className="submission-meta">
              <div><dt>Baseline date</dt><dd>{formatDay(progress.baseline.date)}</dd></div>
              <div><dt>Most recent check-in</dt><dd>{member.last_checkin_date ? formatDay(member.last_checkin_date) : 'None yet'}</dd></div>
              <div><dt>Current score</dt><dd>{progress.summary.currentScore === null ? '—' : `${Math.round(progress.summary.currentScore)}/100`}</dd></div>
              <div><dt>Previous score</dt><dd>{progress.summary.previousScore === null ? '—' : `${Math.round(progress.summary.previousScore)}/100`}</dd></div>
              <div><dt>Score change</dt><dd>{signed(progress.summary.change)}</dd></div>
              <div><dt>Next check-in due</dt><dd>{member.next_due ? formatDay(member.next_due) : '—'}</dd></div>
            </dl>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Week</th><th>Dated</th><th>Status</th><th>Score</th><th>Change</th><th>Scoring version</th></tr></thead>
                <tbody>{[...progress.weeks].reverse().map((week) => (
                  <tr key={week.weekNumber}>
                    <td>{weekLabel(week.weekNumber)}</td>
                    <td>{week.entryDate ? formatDay(week.entryDate) : '—'}</td>
                    <td><StatusPill tone={weekTone[week.status]}>{weekText[week.status] || week.status}</StatusPill></td>
                    <td>{week.overall === null ? '—' : `${Math.round(week.overall)}/100`}</td>
                    <td>{signed(week.change)}</td>
                    <td>{week.scoringVersion || '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="settings-note">Scores are shown exactly as calculated under their stored scoring version ({progress.scoringVersion}); nothing is recalculated.</p>
          </>
        ) : <p>{progress.consent.given ? 'Progress tracking is on, but the baseline has not been recorded yet.' : 'This member has not turned on progress tracking.'}</p>}
      </Section>

      <Section title="Barcode Challenge" summary={challenge ? challengeStatusLabels[challengeState.status] : 'Not registered'}>
        {!challenge ? <p>This member has not registered for the 30-Day Barcode Challenge.</p> : (
          <>
            <dl className="submission-meta">
              <div><dt>Registration</dt><dd>{formatDateTime(challenge.registered_at)}</dd></div>
              <div><dt>Status</dt><dd>{challengeStatusLabels[challengeState.status]}</dd></div>
              <div><dt>Chosen start date</dt><dd>{challenge.start_date ? formatDay(challenge.start_date) : 'Not chosen yet'}</dd></div>
              <div><dt>Current stage</dt><dd>{challengeState.status === 'active' ? `Day ${challengeState.day} of 30` : challengeState.status === 'scheduled' ? `Starts in ${challengeState.daysUntilStart} ${challengeState.daysUntilStart === 1 ? 'day' : 'days'}` : '—'}</dd></div>
              <div><dt>Guide activity</dt><dd>{challenge.guideDownloads} downloads · {challenge.guideViews} views{challenge.lastGuideAt ? ` · last ${formatDate(challenge.lastGuideAt)}` : ''}</dd></div>
              <div><dt>Completion</dt><dd>{challenge.completed_at ? `Completed ${formatDate(challenge.completed_at)}` : challenge.withdrawn_at ? `Withdrew ${formatDate(challenge.withdrawn_at)}` : 'Not completed'}</dd></div>
              <div><dt>Final assessment</dt><dd>{challenge.final_assessment_at ? `Submitted ${formatDate(challenge.final_assessment_at)}` : 'Not submitted'}</dd></div>
              <div><dt>Certificate</dt><dd>{challenge.certificateDownloads ? `Downloaded ${challenge.certificateDownloads} ${challenge.certificateDownloads === 1 ? 'time' : 'times'}` : challenge.completed_at ? 'Available, not downloaded yet' : 'Not available yet'}</dd></div>
            </dl>
            {challengeMilestones.length > 0 && (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>Assessment</th><th>Date</th><th>Status</th></tr></thead>
                  <tbody>{challengeMilestones.map((item) => <tr key={item.key}><td>{item.label}</td><td>{item.date ? formatDay(item.date) : '—'}</td><td><StatusPill tone={milestoneTone[item.state]}>{milestoneText[item.state]}</StatusPill></td></tr>)}</tbody>
                </table>
              </div>
            )}
            <p className="settings-note">Only content-free participation facts are shown. Wellbeing answers stay behind the separate, logged form views.</p>
          </>
        )}
      </Section>

      <Section title="Personal library" summary={`${library.filter((item) => !item.revoked_at).length} resources`}>
        {library.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Resource</th><th>Access</th><th>Granted</th><th>Expiry</th><th>Licence reference</th></tr></thead>
              <tbody>{library.map((item) => (
                <tr key={item.id}>
                  <td>{item.title || item.product}</td>
                  <td><StatusPill tone={item.revoked_at ? 'grey' : 'green'}>{sourceLabels[item.source] || item.source}</StatusPill>{item.revoked_at && <small>Revoked {formatDate(item.revoked_at)}</small>}{item.reason && <small>{item.reason}</small>}</td>
                  <td>{formatDate(item.granted_at)}</td>
                  <td>{item.expires_at ? formatDate(item.expires_at) : 'No expiry'}</td>
                  <td><code className="admin-wrap">{item.reference || '—'}</code></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p>No guides or resources in this member’s library yet.</p>}
        <p className="settings-note">Resources included with an active membership appear in the member’s library automatically and are not listed as separate grants.</p>
      </Section>

      <Section title="Purchases &amp; membership" summary={`${orders.length} ${orders.length === 1 ? 'order' : 'orders'} · ${subscriptions.length} ${subscriptions.length === 1 ? 'subscription' : 'subscriptions'}`}>
        {!live && <p className="dashboard-note">Test environment: these are Stripe sandbox records.</p>}
        <h3>Orders</h3>
        {orders.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Product</th><th>Ordered</th><th>Payment</th><th>Amount</th><th>Refunded</th><th>Stripe</th></tr></thead>
              <tbody>{orders.map((order) => (
                <tr key={order.id}>
                  <td>{order.title}<small>One-off purchase</small></td>
                  <td>{formatDateTime(order.created_at)}</td>
                  <td><StatusPill tone={orderTone[order.state]}>{order.state.replace('_', ' ')}</StatusPill>{order.paid_at && <small>Paid {formatDate(order.paid_at)}</small>}</td>
                  <td>{formatMoney(order.amount, order.currency)}</td>
                  <td>{order.refunded ? formatMoney(order.refunded, order.currency) : '—'}</td>
                  <td>{order.payment_intent ? <a href={`${stripeBase}payments/${order.payment_intent}`} target="_blank" rel="noreferrer">Open in Stripe</a> : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p>No orders.</p>}
        <h3>Subscriptions</h3>
        {subscriptions.length ? subscriptions.map((item) => (
          <div key={item.id} className="admin-subcard">
            <p><strong>{item.plan_name}</strong> · <StatusPill tone={subTone[item.status]}>{item.status.replace('_', ' ')}</StatusPill> · {formatMoney(item.amount, item.currency)} per {item.billing_interval}</p>
            <p className="settings-note">Started {formatDate(item.started_at || item.created_at)}{item.current_period_end ? ` · ${item.cancel_at_period_end ? 'ends' : 'renews'} ${formatDate(item.current_period_end)}` : ''}{item.canceled_at ? ` · cancelled ${formatDate(item.canceled_at)}` : ''}{item.ended_at ? ` · ended ${formatDate(item.ended_at)}` : ''}{item.stripe_subscription && <> · <a href={`${stripeBase}subscriptions/${item.stripe_subscription}`} target="_blank" rel="noreferrer">Open in Stripe</a></>}</p>
            {item.invoices.length > 0 && <ul className="admin-history">{item.invoices.map((invoice) => <li key={invoice.id}>{invoice.number || 'Invoice'} · {invoice.status} · {formatMoney(invoice.amount_paid, invoice.currency)}{invoice.amount_refunded ? ` · refunded ${formatMoney(invoice.amount_refunded, invoice.currency)}` : ''} · {formatDate(invoice.paid_at)}</li>)}</ul>}
          </div>
        )) : <p>No paid subscriptions.</p>}
        <p className="settings-note">Refunds and cancellations are made from Orders and sales or Subscriptions, with a confirmation step.</p>
      </Section>

      <Section title="Communications" summary={`${emails.length} ${emails.length === 1 ? 'email' : 'emails'}${messages?.unread ? ` · ${messages.unread} unread messages` : ''}`}>
        {messages?.total > 0 && onNavigate && <p><button className="text-button inline" type="button" onClick={() => onNavigate({ tab: 'messages', status: messages.unread ? 'new' : '' })}>Open messages ({messages.unread} unread)</button></p>}
        {emails.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Email</th><th>Requested</th><th>Status</th><th>Detail</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{emails.map((item) => (
                <tr key={item.id}>
                  <td>{kindLabels[item.kind] || item.kind}<small>Template {item.template_version}</small></td>
                  <td>{formatDateTime(item.created_at)}</td>
                  <td><StatusPill tone={emailStatusTone[item.status]}>{emailStatusLabels[item.status]}</StatusPill></td>
                  <td>{item.last_error || (item.sent_at ? `Accepted ${formatDateTime(item.sent_at)}` : '—')}{openEmail === item.id && <EmailHistory id={item.id} />}</td>
                  <td><button className="text-button" type="button" onClick={() => setOpenEmail(openEmail === item.id ? '' : item.id)}>{openEmail === item.id ? 'Hide history' : 'View history'}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p>No emails have been sent to this member.</p>}
      </Section>

      <Section title="Referrals" summary={`${referrals.length} invited${referredBy ? ' · was referred' : ''}`}>
        {referrals.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Invited</th><th>Friend</th><th>Status</th><th>Email</th><th>Registered</th></tr></thead>
              <tbody>{referrals.map((item) => {
                const stage = referralStage({ ...item, onboarded_at: item.registered_onboarded ? item.registered_at : null });
                return (
                  <tr key={item.id}>
                    <td>{formatDate(item.created_at)}</td>
                    <td>{item.recipient_name || '—'}<small>{item.recipient_email || 'No address given'}</small></td>
                    <td><StatusPill tone={referralStageTone[stage]}>{referralStageLabels[stage]}</StatusPill></td>
                    <td>{item.email_status ? <StatusPill tone={emailStatusTone[item.email_status]}>{emailStatusLabels[item.email_status]}</StatusPill> : <small>Not emailed by us</small>}</td>
                    <td>{item.registered_at ? <>{formatDate(item.registered_at)}<small>{item.registered_name}</small></> : '—'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <p>This member has not referred anyone yet.</p>}
      </Section>

      <Section title="Internal notes" summary={`${notes.length} private ${notes.length === 1 ? 'note' : 'notes'}`}>
        {notes.length ? (
          <ul className="admin-notes">{notes.map((note) => (
            <li key={note.id}><p>{note.body}</p><small>{formatDateTime(note.created_at)} · {note.author_name || 'Admin'}{note.submission_id ? ' · on a check-in' : ''}</small></li>
          ))}</ul>
        ) : <p>No private notes yet.</p>}
        <NoteForm memberId={id} onSaved={load} />
        <p className="settings-note">Private notes are only visible to authorised admins, cannot be edited after saving, and each one is recorded in the audit history.</p>
      </Section>

      <Section title="Activity history" summary={`${timeline.length} events`}>
        {timeline.length ? (
          <ol className="admin-timeline">{timeline.map((event, index) => (
            <li key={`${event.at}-${index}`} className={`is-${event.type}`}><time dateTime={event.at}>{formatDateTime(event.at)}</time> {event.label}</li>
          ))}</ol>
        ) : <p>No activity recorded yet.</p>}
        <p className="settings-note">The timeline never shows questionnaire answers.</p>
      </Section>

      {dialog && <ReminderDialog type={dialog.type} members={dialog.members} onClose={() => setDialog(null)} onSent={() => { load(); onChanged?.(); }} />}
    </div>
  );
}
