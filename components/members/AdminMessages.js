import { useState } from 'react';
import BrandLoader from '../BrandLoader';
import { Pager, StatusPill, formatDateTime, useAdminData } from './AdminUi';

const views = [['new:', 'Unread'], ['new:support', 'Support requests'], ['new:general', 'Other unread'], [':', 'All messages'], ['read:', 'Read']];

// Member contact messages. Counts cover every message; the list is paged.
export default function AdminMessages({ initialStatus = 'new', initialTopic = '', onOpenMember, onChanged }) {
  const [filters, setFilters] = useState({ status: initialStatus, topic: initialTopic, q: '', page: 1 });
  const [term, setTerm] = useState('');
  const [notice, setNotice] = useState('');
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value).map(([key, value]) => [key, String(value)]));
  const { data, loading, error, reload } = useAdminData(`/api/admin/messages?${params}`);

  const mark = async (id, status) => {
    setNotice('');
    const response = await fetch('/api/admin/messages', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setNotice(result.error || 'That change could not be saved.'); return; }
    setNotice(status === 'read' ? 'Marked as read.' : 'Marked as unread.');
    reload();
    onChanged?.();
  };

  if (loading && !data) return <BrandLoader label="Loading messages…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const { counts, messages } = data;
  const current = `${filters.status}:${filters.topic}`;
  return (
    <section className="profile-panel">
      <div className="admin-panel-head">
        <h2>Messages <small>{counts.unread} unread of {counts.total}</small></h2>
        <button className="member-button secondary" type="button" onClick={reload} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      <p className="dashboard-note">{counts.support} unread {counts.support === 1 ? 'request' : 'requests'} for practical support · {counts.general} other unread {counts.general === 1 ? 'message' : 'messages'}. Reply from your own email; never copy questionnaire answers into a reply.</p>
      <div className="review-filters" role="group" aria-label="Show">
        {views.map(([value, label]) => {
          const [status, topic] = value.split(':');
          return <button key={value} type="button" className={current === value ? 'is-active' : ''} aria-pressed={current === value} onClick={() => setFilters((old) => ({ ...old, status, topic, page: 1 }))}>{label}</button>;
        })}
      </div>
      <form className="admin-search" role="search" onSubmit={(event) => { event.preventDefault(); setFilters((old) => ({ ...old, q: term.trim(), page: 1 })); }}>
        <label className="sr-only" htmlFor="message-search">Search messages</label>
        <input id="message-search" className="wq-input" type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search by name, email or message text" />
        <button className="member-button" type="submit">Search</button>
      </form>
      {notice && <p className="dashboard-note" role="status">{notice}</p>}
      {!messages.length && <p className="admin-empty-state">{filters.status === 'new' ? 'No unread messages. You’re all caught up.' : 'No messages match.'}</p>}
      <ul className="admin-messages">
        {messages.map((item) => (
          <li key={item.id} className={item.status === 'new' ? 'is-new' : ''}>
            <div className="admin-messages__head">
              {onOpenMember ? <button className="text-button inline" type="button" onClick={() => onOpenMember(item.user_id)}>{item.display_name || 'Member'}</button> : <strong>{item.display_name}</strong>}
              <StatusPill tone={item.topic === 'Practical support' ? 'red' : 'blue'}>{item.topic}</StatusPill>
              <StatusPill tone={item.status === 'new' ? 'amber' : 'grey'}>{item.status === 'new' ? 'Unread' : 'Read'}</StatusPill>
              <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
            </div>
            <p>{item.message}</p>
            <div>Reply to <a className="admin-wrap" href={`mailto:${item.reply_email}`}>{item.reply_email}</a>
              {item.status === 'new'
                ? <button className="text-button" type="button" onClick={() => mark(item.id, 'read')}>Mark as read</button>
                : <button className="text-button" type="button" onClick={() => mark(item.id, 'new')}>Mark as unread</button>}
            </div>
          </li>
        ))}
      </ul>
      <Pager page={data.page} pages={data.pages} total={data.total} noun="messages" busy={loading} onPage={(page) => setFilters((old) => ({ ...old, page }))} />
    </section>
  );
}
