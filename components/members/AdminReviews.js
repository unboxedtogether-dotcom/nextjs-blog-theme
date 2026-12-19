import { useState } from 'react';
import { ConfirmDialog, Pager, SaveStatus, useAdminData } from './AdminUi';
import Stars from '../book/Stars';
import BrandLoader from '../BrandLoader';

const formatDate = (value) => (value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const filters = [['pending', 'Awaiting review'], ['approved', 'Published'], ['rejected', 'Rejected'], ['removed', 'Removed'], ['all', 'All']];
const statusLabels = { pending: 'Awaiting review', approved: 'Published', rejected: 'Rejected', removed: 'Removed from site' };

// Moderators change publication status only. Review text and ratings are shown exactly as submitted.
export default function AdminReviews({ initialStatus = 'pending', onChanged }) {
  const [filter, setFilter] = useState(filters.some(([key]) => key === initialStatus) ? initialStatus : 'pending');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState({ text: '', tone: '' });
  const [confirmDelete, setConfirmDelete] = useState(null);
  const { data, error, loading, reload } = useAdminData(`/api/admin/reviews?page=${page}${filter === 'all' ? '' : `&status=${filter}`}`);

  const send = async (id, method, body, done) => {
    setBusy(id);
    setNotice({ text: '', tone: '' });
    try {
      const response = await fetch('/api/admin/reviews', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'That change could not be saved.');
      setNotice({ text: done, tone: 'green' });
      reload();
      onChanged?.();
    } catch (failure) {
      setNotice({ text: failure.message, tone: 'red' });
    }
    setBusy('');
    setConfirmDelete(null);
  };
  const setStatus = (id, status) => send(id, 'PATCH', { status }, `Review moved to “${statusLabels[status]}”.`);

  if (loading && !data) return <BrandLoader label="Loading reviews…" />;
  if (error && !data) return <p className="onboarding-error" role="alert">{error}</p>;
  const counts = { ...data.counts, all: data.counts.total };
  const shown = data.reviews;

  return (
    <section className="profile-panel">
      <h2>Book reviews</h2>
      <p>Approve genuine reviews — positive and negative alike. Reject spam or abusive content. Reviewer email addresses are private and never published.</p>
      <div className="review-filters" role="group" aria-label="Filter reviews">
        {filters.map(([key, label]) => <button key={key} type="button" className={filter === key ? 'is-active' : ''} aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }}>{label} ({counts[key] ?? 0})</button>)}
      </div>
      <SaveStatus status={notice} />
      {shown.length === 0 && <p className="admin-empty-state">{filter === 'pending' ? 'No reviews are waiting for moderation.' : 'No reviews here.'}</p>}
      <ul className="admin-reviews">
        {shown.map((review) => (
          <li key={review.id} className={`admin-review is-${review.status}`}>
            <div className="admin-review__head">
              <Stars rating={review.rating} />
              <span className={`review-status is-${review.status}`}>{statusLabels[review.status]}</span>
            </div>
            <h3>{review.headline}</h3>
            <p className="admin-review__body">{review.body}</p>
            <dl className="admin-review__meta">
              <div><dt>Name</dt><dd>{review.display_name}{review.from_member ? ' (member)' : ''}</dd></div>
              <div><dt>Email (private)</dt><dd><a className="admin-wrap" href={`mailto:${review.email}`}>{review.email}</a></dd></div>
              <div><dt>Bought from</dt><dd>{review.purchase_location || 'Not given'}</dd></div>
              <div><dt>Submitted</dt><dd>{formatDate(review.created_at)}</dd></div>
              {review.moderated_at && <div><dt>Last moderated</dt><dd>{formatDate(review.moderated_at)} by {review.moderated_by}</dd></div>}
            </dl>
            <div className="card-actions">
              {review.status !== 'approved' && <button className="member-button" type="button" disabled={busy === review.id} onClick={() => setStatus(review.id, 'approved')}>Approve and publish</button>}
              {review.status === 'approved' && <button className="member-button secondary" type="button" disabled={busy === review.id} onClick={() => setStatus(review.id, 'removed')}>Remove from site</button>}
              {review.status !== 'rejected' && review.status !== 'approved' && <button className="member-button secondary" type="button" disabled={busy === review.id} onClick={() => setStatus(review.id, 'rejected')}>Reject (spam or abuse)</button>}
              {review.status !== 'pending' && <button className="text-button" type="button" disabled={busy === review.id} onClick={() => setStatus(review.id, 'pending')}>Move back to awaiting review</button>}
              {review.status === 'rejected' && <button className="text-button danger-text" type="button" disabled={busy === review.id} onClick={() => setConfirmDelete(review)}>Delete permanently…</button>}
            </div>
          </li>
        ))}
      </ul>
      <Pager page={data.page} pages={data.pages} total={data.total} noun="reviews" onPage={setPage} busy={loading} />
      {confirmDelete && (
        <ConfirmDialog title="Delete this review permanently?" confirmLabel="Delete review" danger busy={busy === confirmDelete.id} onCancel={() => setConfirmDelete(null)} onConfirm={() => send(confirmDelete.id, 'DELETE', {}, 'Review deleted.')}>
          <p>“{confirmDelete.headline}” by {confirmDelete.display_name} is removed for good. Only rejected reviews can be deleted. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
