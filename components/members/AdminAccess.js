import { useState } from 'react';
import BrandLoader from '../BrandLoader';
import { ConfirmDialog, Pager, SaveStatus, formatDateTime, useAdminData } from './AdminUi';

const actionLabels = {
  view_dashboard: 'Opened the Team Dashboard', view_system_status: 'Checked System status',
  view_questionnaires: 'Viewed questionnaires', list_questionnaires: 'Listed questionnaires', view_questionnaire: 'Viewed a questionnaire',
  list_messages: 'Listed messages', mark_message_read: 'Marked a message as read', mark_message_unread: 'Marked a message as unread',
  list_members: 'Listed members', search_members: 'Searched members', view_member_record: 'Opened a member record',
  list_member_progress: 'Listed member progress', search_member_progress: 'Searched member progress', view_member_progress: 'Viewed member progress',
  list_checkin_submissions: 'Listed check-in submissions', view_submission: 'Opened a submission',
  add_private_note: 'Added a private note', export_member_report: 'Exported a progress report', view_access_log: 'Viewed the activity history',
  allowlist_add: 'Added an admin', allowlist_remove: 'Removed an admin', allowlist_role: 'Changed an admin role', allowlist_confirm: 'Confirmed an admin email',
  list_member_types: 'Listed member types', set_member_type: 'Changed a member type',
  send_reminder: 'Sent a reminder email', send_reminders: 'Sent reminder emails', retry_email: 'Retried an email',
  list_emails: 'Listed emails', view_email: 'Opened an email', list_referrals: 'Listed referrals',
  moderate_review: 'Moderated a book review', delete_review: 'Deleted a book review',
  list_prospects: 'Listed prospective members', view_prospect: 'Viewed a prospective member', export_prospects: 'Exported contacts',
  erase_prospect: 'Deleted a prospective member', prospect_support_status: 'Updated a support request', prospect_withdraw_permission: 'Recorded a permission withdrawal',
  challenge_view_stats: 'Viewed Barcode Challenge figures', challenge_export_aggregate: 'Exported Barcode Challenge figures',
  challenge_view_testimonials: 'Viewed testimonials', challenge_testimonial_status: 'Changed a testimonial',
  // Products and payments audit
  campaign_saved: 'Saved a promotion banner', category_saved: 'Saved a resource category', complimentary_granted: 'Granted complimentary access',
  complimentary_revoked: 'Revoked complimentary access', edition_published: 'Released an edition', licence_lookup: 'Looked up a licence',
  membership_plan_saved: 'Saved a membership plan', membership_tier_saved: 'Saved a membership tier', navigation_changed: 'Changed website navigation',
  order_refunded: 'Refunded an order', payment_reconciled: 'Reconciled a payment', product_saved: 'Saved a product',
  publication_uploaded: 'Uploaded a file', reader_denied: 'Reader access refused', sales_export: 'Exported sales',
  sandbox_catalogue_prepared: 'Prepared the sandbox catalogue',
};
const humanise = (action) => actionLabels[action] || String(action || '').replace(/[_-]+/g, ' ').replace(/^./, (char) => char.toUpperCase());
const detailLabels = { checkin: 'Check-in reminder', welcome: 'Welcome form reminder', baseline: 'Onboarding reminder', free: 'Free Member', subscribed: 'Subscribed Member', moderator: 'Moderator', commerce: 'Products and payments log' };
const roleLabels = { admin: 'Admin', owner: 'Owner' };

async function send(method, email, role, confirmed) {
  const response = await fetch('/api/admin/access', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, role, confirmed }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'That change could not be saved.');
  return data.entries;
}

function Allowlist() {
  const { data, error, loading, reload } = useAdminData('/api/admin/access?pageSize=10');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState({ text: '', tone: '' });
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = async ({ method, email: value, role, done, confirmed }) => {
    setBusy(true);
    setStatus({ text: 'Saving…', tone: 'blue' });
    try {
      await send(method, value, role, confirmed);
      setStatus({ text: done, tone: 'green' });
      if (method === 'POST') setEmail('');
      reload();
    } catch (failure) {
      setStatus({ text: failure.message, tone: 'red' });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };
  if (loading && !data) return <BrandLoader label="Loading admin access…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const owners = data.entries.filter((entry) => entry.role === 'owner').length;
  const held = data.entries.filter((entry) => entry.owner_confirmation_required);
  return (
    <section className="profile-panel">
      <h2>Admin access</h2>
      {held.length > 0 && (
        <div className="ci-warning" role="note">
          <p><strong>Please check {held.length === 1 ? 'this address' : 'these addresses'}:</strong> {held.map((entry) => entry.email).join(', ')}</p>
          <p>It may be a typing mistake. While it is on hold, no new account can use it to open member records. {data.role === 'owner' ? 'If it is a real team address, confirm it below. If not, remove it.' : 'Ask an owner to confirm or remove it.'}</p>
        </div>
      )}
      <p>Access to the team area needs both the Identity <strong>admin</strong> role and an entry here. An email is linked to its Identity account the first time that admin opens the team area; after that, only the linked account counts.</p>
      <p>Each entry is an <strong>Admin</strong> or an <strong>Owner</strong>. Both have the same team area access; only owners can change roles or remove an owner. You cannot remove your own access, and the team always keeps at least one owner. You are signed in as {roleLabels[data.role] || data.role}.</p>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {data.entries.map((entry) => {
              const lastOwner = entry.role === 'owner' && owners <= 1;
              return (
                <tr key={entry.email}>
                  <td className="admin-wrap">{entry.email}{entry.isYou ? ' (you)' : ''}</td>
                  <td>
                    {data.role === 'owner' && !entry.isYou && !lastOwner ? (
                      <select className="wq-input" aria-label={`Role for ${entry.email}`} value={entry.role} disabled={busy}
                        onChange={(event) => setConfirm({ method: 'PATCH', email: entry.email, role: event.target.value, title: `Make ${entry.email} ${roleLabels[event.target.value] === 'Owner' ? 'an Owner' : 'an Admin'}?`, text: event.target.value === 'owner' ? 'Owners can add and remove admins and other owners.' : 'They keep team area access but can no longer change roles or remove owners.', label: 'Change role', done: 'Role changed.' })}>
                        {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    ) : roleLabels[entry.role]}
                  </td>
                  <td>{entry.owner_confirmation_required && <strong>On hold: needs checking. </strong>}{entry.bound ? `Linked ${formatDateTime(entry.bound_at)}` : 'Waiting for first sign-in'}</td>
                  <td>{formatDateTime(entry.added_at)}</td>
                  <td>{entry.owner_confirmation_required && data.role === 'owner' && !entry.isYou && (
                    <button className="text-button" type="button" disabled={busy} onClick={() => setConfirm({ method: 'PATCH', email: entry.email, confirmed: true, title: `Confirm ${entry.email}?`, text: 'Check every letter. Whoever controls this inbox could open member health records.', label: 'Yes, this address is correct', done: 'Address confirmed.' })}>Confirm…</button>
                  )}{!entry.isYou && !lastOwner && (entry.role !== 'owner' || data.role === 'owner') && (
                    <button className="text-button danger" type="button" disabled={busy} onClick={() => setConfirm({ method: 'DELETE', email: entry.email, title: `Remove ${entry.email}?`, text: 'They immediately lose access to the team area and member records. Their member account is not affected.', label: 'Remove access', danger: true, done: 'Access removed.' })}>Remove…</button>
                  )}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setConfirm({ method: 'POST', email: email.trim(), title: `Give ${email.trim()} admin access?`, text: 'They can see member records, questionnaires and messages once they also have the admin role in Netlify Identity.', label: 'Add admin', done: 'Admin added.' }); }}>
        <label className="sr-only" htmlFor="admin-email">Admin email</label>
        <input id="admin-email" className="wq-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Add an admin by email" />
        <button className="member-button secondary" type="submit" disabled={!email.trim() || busy}>Add…</button>
      </form>
      <SaveStatus status={status} />
      <p className="dashboard-note">The person also needs the admin role in Netlify Identity. Remove addresses that are no longer in use.</p>
      {confirm && (
        <ConfirmDialog title={confirm.title} confirmLabel={confirm.label} danger={confirm.danger} busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => change(confirm)}>
          <p>{confirm.text}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function AuditLog() {
  const [log, setLog] = useState('member');
  const [changesOnly, setChangesOnly] = useState(false);
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), pageSize: '50' });
  if (log === 'commerce') params.set('log', 'commerce');
  else if (changesOnly) params.set('filter', 'changes');
  if (term) params.set('q', term);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const { data, error, loading } = useAdminData(`/api/admin/access?${params}`);
  const reset = (fn) => (event) => { fn(event.target.value); setPage(1); };
  return (
    <section className="profile-panel">
      <h2>Activity and audit history</h2>
      <p className="dashboard-note">Every time an admin views or changes member information, or changes products, prices, access or settings, it is recorded here. Entries cannot be edited or deleted.</p>
      <div className="review-filters" role="group" aria-label="Which history">
        <button type="button" aria-pressed={log === 'member' && !changesOnly} className={log === 'member' && !changesOnly ? 'is-active' : ''} onClick={() => { setLog('member'); setChangesOnly(false); setPage(1); }}>Member records: everything</button>
        <button type="button" aria-pressed={log === 'member' && changesOnly} className={log === 'member' && changesOnly ? 'is-active' : ''} onClick={() => { setLog('member'); setChangesOnly(true); setPage(1); }}>Member records: changes only</button>
        <button type="button" aria-pressed={log === 'commerce'} className={log === 'commerce' ? 'is-active' : ''} onClick={() => { setLog('commerce'); setPage(1); }}>Products, payments and settings</button>
      </div>
      <form className="admin-filter-grid" onSubmit={(event) => { event.preventDefault(); setTerm(q.trim()); setPage(1); }}>
        <label className="admin-field"><span>Search admin, member or action</span><input className="wq-input" value={q} onChange={(event) => setQ(event.target.value)} /></label>
        <label className="admin-field"><span>From</span><input className="wq-input" type="date" value={from} onChange={reset(setFrom)} /></label>
        <label className="admin-field"><span>Through</span><input className="wq-input" type="date" value={to} onChange={reset(setTo)} /></label>
        <div className="admin-field"><span aria-hidden="true">&nbsp;</span><button className="member-button secondary" type="submit">Search</button></div>
      </form>
      {error && <p className="onboarding-error" role="alert">{error}</p>}
      {loading && !data ? <BrandLoader label="Loading history…" /> : data && (
        <>
          {!data.log.length ? <p className="admin-empty-state">No entries match these filters.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-table--cards">
                {log === 'commerce' ? (
                  <>
                    <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Item</th></tr></thead>
                    <tbody>{data.log.map((row) => <tr key={row.id}><td>{formatDateTime(row.created_at)}</td><td>{row.actor_name || 'System'}</td><td>{humanise(row.action)}</td><td className="admin-wrap">{row.resource || '—'}</td></tr>)}</tbody>
                  </>
                ) : (
                  <>
                    <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Member</th><th>Detail</th></tr></thead>
                    <tbody>{data.log.map((row) => <tr key={row.id}><td>{formatDateTime(row.accessed_at)}</td><td>{row.admin_name || 'Unknown admin'}</td><td>{humanise(row.action)}</td><td>{row.member_name || (row.member_user_id ? 'Unknown member' : '—')}</td><td className="admin-wrap">{detailLabels[row.detail] || row.detail || row.resource_type || ''}</td></tr>)}</tbody>
                  </>
                )}
              </table>
            </div>
          )}
          <Pager page={data.page} pages={data.pages} total={data.total} noun="entries" onPage={setPage} busy={loading} />
        </>
      )}
    </section>
  );
}

export default function AdminAccess({ view = 'allowlist' }) {
  return view === 'audit' ? <AuditLog /> : <Allowlist />;
}
