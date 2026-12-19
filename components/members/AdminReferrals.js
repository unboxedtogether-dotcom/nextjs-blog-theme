import { useState } from 'react';
import BrandLoader from '../BrandLoader';
import { emailStatusLabels, emailStatusTone, referralMilestones, referralStage, referralStageLabels, referralStageTone } from '../../utils/member-status.mjs';
import { Pager, StatusPill, formatDate, useAdminData } from './AdminUi';

// Every referral with its furthest milestone. Each card opens exactly the
// referrals it counts: a referral keeps every milestone it has reached.
// Recipient addresses are shown to admins only; tokens never reach the browser.
export default function AdminReferrals({ initialMilestone = 'created', onOpenMember }) {
  const [filters, setFilters] = useState({ milestone: referralMilestones[initialMilestone] ? initialMilestone : 'created', q: '', page: 1 });
  const [term, setTerm] = useState('');
  const params = new URLSearchParams({ view: 'referrals', milestone: filters.milestone, q: filters.q, page: String(filters.page) });
  const { data, loading, error, reload } = useAdminData(`/api/admin/members?${params}`);

  if (loading && !data) return <BrandLoader label="Loading referrals…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const totals = data.communications.referrals;
  const rows = data.referrals.map((item) => ({ ...item, stage: referralStage({ ...item, onboarded_at: item.registered_onboarded ? item.registered_at : null }) }));

  return (
    <div className="admin-progress">
      <section className="profile-panel">
        <div className="admin-panel-head">
          <h2>Referrals</h2>
          <button className="member-button secondary" type="button" onClick={reload} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
        <p>Members share a personal invitation link themselves. Unboxed Together only emails a friend directly when that person had already given verified consent to our emails, so most invitations are shared by the member. Link opens are recorded without cookies.</p>
        <ul className="admin-tiles is-interactive is-compact">
          {Object.entries(referralMilestones).map(([key, item]) => (
            <li key={key} className={filters.milestone === key ? 'is-current' : ''}>
              <button type="button" aria-pressed={filters.milestone === key} onClick={() => setFilters((old) => ({ ...old, milestone: key, page: 1 }))}><strong>{totals.milestones[key]}</strong><span>{item.label}</span></button>
            </li>
          ))}
        </ul>
        {totals.topReferrers.length > 0 && (
          <>
            <h3>Most active referrers</h3>
            <ol className="admin-history">{totals.topReferrers.map((item) => <li key={item.id}><button className="text-button inline" type="button" onClick={() => onOpenMember(item.id)}>{item.display_name || 'Member'}</button> — {item.referrals} invited, {item.registered} registered</li>)}</ol>
          </>
        )}
      </section>
      <section className="profile-panel">
        <h2>{referralMilestones[filters.milestone].label}: {data.total}</h2>
        <form className="admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setFilters((old) => ({ ...old, q: term.trim(), page: 1 })); }}>
          <label className="sr-only" htmlFor="referral-search">Search referrals</label>
          <input id="referral-search" className="wq-input" type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search by member, friend or email" />
          <button className="member-button" type="submit">Search</button>
        </form>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Referred by</th><th>Friend</th><th>Invited</th><th>Furthest stage</th><th>Email</th><th>Opened</th><th>Registered</th></tr></thead>
            <tbody>{rows.map((item) => (
              <tr key={item.id}>
                <td><button className="text-button inline" type="button" onClick={() => onOpenMember(item.referrer_user_id)}>{item.referrer_name || 'Member'}</button>{item.source === 'legacy_email' && <small>From the earlier email form</small>}</td>
                <td className="admin-wrap">{item.recipient_name || '—'}<small>{item.recipient_email || 'Link only'}</small></td>
                <td>{formatDate(item.created_at)}</td>
                <td><StatusPill tone={referralStageTone[item.stage]}>{referralStageLabels[item.stage]}</StatusPill></td>
                <td>{item.email_status ? <StatusPill tone={emailStatusTone[item.email_status]}>{emailStatusLabels[item.email_status]}</StatusPill> : <small>Not emailed by us</small>}{item.email_error && <small>{item.email_error}</small>}</td>
                <td>{item.first_opened_at ? <>{formatDate(item.first_opened_at)}<small>{item.open_count} {item.open_count === 1 ? 'visit' : 'visits'}</small></> : '—'}</td>
                <td>{item.registered_user_id ? <button className="text-button inline" type="button" onClick={() => onOpenMember(item.registered_user_id)}>{item.registered_name || 'Member'}</button> : '—'}{item.registered_at && <small>{formatDate(item.registered_at)}</small>}</td>
              </tr>
            ))}</tbody>
          </table>
          {!rows.length && <p className="admin-empty-state">No referrals at this stage yet.</p>}
        </div>
        <Pager page={data.page} pages={data.pages} total={data.total} noun="referrals" busy={loading} onPage={(page) => setFilters((old) => ({ ...old, page }))} />
      </section>
    </div>
  );
}
