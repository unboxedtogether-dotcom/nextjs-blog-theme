import { useState } from 'react';
import { ConfirmDialog, SaveStatus, postJson, readJson } from './AdminUi';

const results = {
  sent: { text: 'Verification reminder accepted by the email provider.', tone: 'green' },
  queued: { text: 'Verification reminder queued. It has not been confirmed as sent.' },
  cancelled: { text: 'The reminder was cancelled and no email was sent.', tone: 'red' },
  failed: { text: 'The reminder could not be sent. Check the member’s email history.', tone: 'red' },
};

export default function AdminVerificationReminder({ member, live, emailDelivery, compact = false, onRequested }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  if (member.email_verified) return null;
  if (member.identity_invite_pending) return <small>Invitation pending; this reminder is for signups only.</small>;
  if (!member.verification_reminder_eligible) return <small>No eligible signup email could be confirmed.</small>;

  const unavailable = !live ? 'Available on the live site only.'
    : !emailDelivery ? 'Reminder email delivery is not configured.'
    : member.email_suppressed ? 'Email delivery is blocked for this address.' : '';

  const send = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const response = await postJson('/api/admin/members', { action: 'send_verification_reminder', member: member.id });
      const { status: result } = await readJson(response, 'The reminder could not be requested.');
      setStatus(results[result] || results.queued);
      onRequested?.();
    } catch (error) {
      setStatus({ text: error.message, tone: 'red' });
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <div>
      <button className={compact ? 'text-button' : 'member-button secondary'} type="button" disabled={Boolean(unavailable) || busy} onClick={() => setConfirm(true)}>Send verification reminder</button>
      {unavailable && <small>{unavailable}</small>}
      <SaveStatus status={status} />
      {confirm && <ConfirmDialog title="Send verification reminder?" confirmLabel="Send reminder" busy={busy} onConfirm={send} onCancel={() => setConfirm(false)}>
        <p>Send instructions to <strong className="admin-wrap">{member.email}</strong> for requesting a fresh verification link from the login page. This reminder does not contain a verification link.</p>
      </ConfirmDialog>}
    </div>
  );
}
