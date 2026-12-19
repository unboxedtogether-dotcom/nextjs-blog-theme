import { useState } from 'react';
import BrandLoader from '../BrandLoader';
import { ConfirmDialog, Pager, SaveStatus, StatusPill, readJson, useAdminData } from './AdminUi';
import { assignableMemberTypes, memberTypes } from '../../utils/member-types.mjs';

const subscriptionNames = { active: 'Active', trialing: 'Trial', past_due: 'Past due', unpaid: 'Unpaid', canceled: 'Cancelled', incomplete: 'Incomplete', incomplete_expired: 'Expired', paused: 'Paused' };
const typeFilters = [['', 'All members'], ['free', 'Free Member'], ['subscribed', 'Subscribed Member'], ['moderator', 'Moderator'], ['admin', 'Admin or Owner']];

function Subscription({ value }) {
  if (!value) return <span className="settings-note">No paid subscription</span>;
  return <StatusPill tone={value.paid ? (value.status === 'past_due' ? 'amber' : 'green') : 'grey'}>{value.plan}: {subscriptionNames[value.status] || value.status}{value.cancelling ? ', cancelling' : ''}</StatusPill>;
}

/**
 * Manual profile labels (Free, Subscribed, Moderator). The label is shown on
 * the member's dashboard only: paid access always comes from the Stripe
 * subscription, shown alongside so the two can be compared.
 */
export default function AdminMemberTypes({ onOpenMember }) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState({ text: '', tone: '' });
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams({ page: String(page) });
  if (term) params.set('q', term);
  if (type) params.set('type', type);
  const { data, error, loading, reload } = useAdminData(`/api/admin/member-types?${params}`);

  const assign = async () => {
    setBusy(true);
    try {
      await readJson(await fetch('/api/admin/member-types', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ member: confirm.member.id, memberType: confirm.type }) }), 'That change could not be saved.');
      setStatus({ text: `${confirm.member.display_name || 'Member'} is now shown as ${memberTypes[confirm.type]}.`, tone: 'green' });
      reload();
    } catch (failure) {
      setStatus({ text: failure.message, tone: 'red' });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  if (loading && !data) return <BrandLoader label="Loading member types…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const counts = data.counts;
  const mismatch = (member) => member.memberType === 'subscribed' && !member.subscription?.paid;

  return (
    <section className="profile-panel">
      <h2>Member types</h2>
      <p>The member type is a label shown under the member’s name on their dashboard. <strong>It does not give or remove paid access.</strong> Paid membership comes only from an active Stripe subscription, shown in its own column, and can only change through Stripe checkout, the billing portal or Subscriptions. Admins and Owners are managed in Admin access.</p>
      <p className="dashboard-note">Free Member: {counts.free} · Subscribed Member (label): {counts.subscribed} · Moderator: {counts.moderator} · Admin or Owner: {counts.admin} · Paid subscriptions in Stripe: {counts.paidSubscriptions}</p>
      <form className="admin-filter-grid" onSubmit={(event) => { event.preventDefault(); setTerm(q.trim()); setPage(1); }}>
        <label className="admin-field"><span>Find a member</span><input className="wq-input" type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Name or email" /></label>
        <label className="admin-field"><span>Member type</span><select className="wq-input" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}>{typeFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="admin-field"><span aria-hidden="true">&nbsp;</span><button className="member-button secondary" type="submit">Search</button></div>
      </form>
      <SaveStatus status={status} />
      {!data.members.length ? <p className="admin-empty-state">No members match.</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table--cards">
            <thead><tr><th>Name</th><th>Email</th><th>Stripe subscription</th><th>Member type label</th></tr></thead>
            <tbody>
              {data.members.map((member) => (
                <tr key={member.id}>
                  <td>{onOpenMember ? <button className="text-button" type="button" onClick={() => onOpenMember(member.id)}>{member.display_name || 'Member'}</button> : member.display_name || 'Member'}</td>
                  <td className="admin-wrap">{member.email || '—'}</td>
                  <td><Subscription value={member.subscription} /></td>
                  <td>
                    {member.managedByAllowlist ? `${memberTypes[member.memberType]} (Admin access)` : (
                      <select className="wq-input" aria-label={`Member type for ${member.display_name || 'member'}`} value={member.memberType} disabled={busy} onChange={(event) => setConfirm({ member, type: event.target.value })}>
                        {assignableMemberTypes.map((value) => <option key={value} value={value}>{memberTypes[value]}</option>)}
                      </select>
                    )}
                    {mismatch(member) && <small className="admin-hint is-amber">Label says Subscribed, but Stripe has no paid subscription.</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={data.page} pages={data.pages} total={data.total} noun="members" onPage={setPage} busy={loading} />
      {confirm && (
        <ConfirmDialog title={`Show ${confirm.member.display_name || 'this member'} as ${memberTypes[confirm.type]}?`} confirmLabel="Change label" busy={busy} onCancel={() => setConfirm(null)} onConfirm={assign}>
          <p>This only changes the label on their dashboard.{confirm.type === 'subscribed' && !confirm.member.subscription?.paid ? ' They have no paid Stripe subscription, so they will not get paid membership content.' : ''}{confirm.type !== 'subscribed' && confirm.member.subscription?.paid ? ' Their paid Stripe subscription and its access are not affected.' : ''}{confirm.type === 'moderator' ? ' Moderators have the same access as other members for now.' : ''}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
