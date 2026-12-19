import { useState } from 'react';
import BrandLoader from '../BrandLoader';
import MemberDetail from './AdminQuestionnaireDetail';
import { Pager, StatusPill, formatDateTime, useAdminData } from './AdminUi';

const filterOptions = [
  ['', 'All members'], ['completed', 'Welcome page completed'], ['not_completed', 'Welcome page not completed'], ['consent', 'Gave consent for pages 2 to 4'],
  ['optional_none', 'Optional sections: none saved'], ['optional_partial', 'Optional sections: partly saved'], ['optional_all', 'Optional sections: all saved'],
];

// Welcome questionnaire status for every member. Answers are only shown
// through the separate, logged "View answers" request, and are read-only.
export default function AdminQuestionnaires({ initialFilter = '', onOpenMember }) {
  const [filters, setFilters] = useState({ filter: initialFilter, q: '', page: 1 });
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState('');
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value).map(([key, value]) => [key, String(value)]));
  const { data, loading, error, reload } = useAdminData(selected ? null : `/api/admin/questionnaires?${params}`);

  if (selected) return <MemberDetail id={selected} onClose={() => setSelected('')} />;
  if (loading && !data) return <BrandLoader label="Loading questionnaires…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const { totals, members } = data;
  return (
    <section className="profile-panel">
      <div className="admin-panel-head">
        <h2>Questionnaires <small>{totals.members} members</small></h2>
        <button className="member-button secondary" type="button" onClick={reload} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      <ul className="admin-tiles is-compact">
        <li><strong>{totals.completed}</strong><span>Welcome page completed (required)</span></li>
        <li><strong>{totals.not_completed}</strong><span>Welcome page not completed</span></li>
        <li><strong>{totals.consent}</strong><span>Consent given for optional pages 2 to 4</span></li>
        <li><strong>{totals.optional_all}</strong><span>All 3 optional sections saved</span></li>
        <li><strong>{totals.optional_partial}</strong><span>Optional sections partly saved</span></li>
        <li><strong>{totals.optional_none}</strong><span>No optional sections saved (welcome done)</span></li>
      </ul>
      <p className="settings-note">Only the first welcome page is required. Optional sections are never overdue or compulsory. Answers cannot be edited by the team; every view is recorded.</p>
      <div className="admin-search">
        <label className="sr-only" htmlFor="questionnaire-filter">Show</label>
        <select id="questionnaire-filter" className="wq-input" value={filters.filter} onChange={(event) => setFilters((old) => ({ ...old, filter: event.target.value, page: 1 }))}>
          {filterOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <form className="admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setFilters((old) => ({ ...old, q: term.trim(), page: 1 })); }}>
        <label className="sr-only" htmlFor="questionnaire-search">Search by name or email</label>
        <input id="questionnaire-search" className="wq-input" type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search by name or email" />
        <button className="member-button" type="submit">Search</button>
      </form>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Member</th><th>Welcome page</th><th>Consent (pages 2–4)</th><th>Optional sections</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {members.map((member) => {
              const saved = [2, 3, 4].filter((number) => member[`section_${number}_saved_at`]);
              return (
                <tr key={member.id}>
                  <td className="admin-table__member">{onOpenMember ? <button className="text-button inline" type="button" onClick={() => onOpenMember(member.id)}>{member.display_name || 'Member'}</button> : member.display_name || 'Member'}<small>{member.email || 'No email on record'}</small></td>
                  <td>{member.completed_at ? <><StatusPill tone="green">Completed</StatusPill><small>{formatDateTime(member.completed_at)}</small></> : <StatusPill tone="grey">Not completed</StatusPill>}</td>
                  <td>{member.consent_given_at ? <><StatusPill tone="green">Given</StatusPill><small>{formatDateTime(member.consent_given_at)}</small></> : <StatusPill tone="grey">Not given</StatusPill>}</td>
                  <td>{saved.length === 3 ? <StatusPill tone="green">All saved</StatusPill> : saved.length ? <StatusPill tone="blue">{`Pages ${saved.join(', ')} saved`}</StatusPill> : <StatusPill tone="grey">None saved</StatusPill>}</td>
                  <td>{member.completed_at ? <button className="text-button" type="button" onClick={() => setSelected(member.id)}>View answers (logged)</button> : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!members.length && <p className="admin-empty-state">No members match.</p>}
      </div>
      <Pager page={data.page} pages={data.pages} total={data.total} noun="members" busy={loading} onPage={(page) => setFilters((old) => ({ ...old, page }))} />
    </section>
  );
}
