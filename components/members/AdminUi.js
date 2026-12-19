import { useCallback, useEffect, useRef, useState } from 'react';
import { reminderTemplates, statusTone } from '../../utils/member-status.mjs';

export const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const formatDateTime = (value) => (value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const formatDay = (value) => (value ? new Date(`${value}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
export const readJson = async (response, fallback) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
};
export const postJson = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Green done, amber due soon, red overdue, grey not applicable, blue in transit.
export function StatusPill({ tone, status, children }) {
  return <span className={`status-pill is-${tone || statusTone[status] || 'grey'}`}>{children}</span>;
}

const outcomeLabels = { sent: 'Accepted by provider', queued: 'Queued', failed: 'Failed', cancelled: 'Cancelled', excluded: 'Not sent' };

// Loads one admin endpoint, keeps the previous data visible while
// refreshing, and reports errors in words. `url` null means "do not load".
export function useAdminData(url) {
  const [tick, setTick] = useState(0);
  const key = url ? `${url}#${tick}` : null;
  const [state, setState] = useState({ key: null, error: '', data: null, loadedAt: null });
  useEffect(() => {
    if (!url) return undefined;
    const controller = new AbortController();
    const requestKey = `${url}#${tick}`;
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (response.status === 401) throw new Error('Your session has expired. Please sign in again to continue.');
        return readJson(response, 'This information could not be loaded.');
      })
      .then((data) => setState({ key: requestKey, error: '', data, loadedAt: new Date().toISOString() }))
      .catch((error) => { if (error.name !== 'AbortError') setState((current) => ({ ...current, key: requestKey, error: error.message })); });
    return () => controller.abort();
  }, [url, tick]);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  // Earlier data stays on screen while a refresh or the next page loads.
  return { data: state.data, error: state.key === key ? state.error : '', loadedAt: state.loadedAt, loading: Boolean(key) && state.key !== key, reload };
}

// Previous / next paging with the total, used by every paged list.
export function Pager({ page, pages, total, noun = 'records', onPage, busy = false }) {
  if (!pages || pages <= 1) return total !== undefined ? <p className="admin-pager__total">{total} {total === 1 ? noun.replace(/s$/, '') : noun}</p> : null;
  return (
    <nav className="admin-pagination" aria-label={`${noun} pages`}>
      <button className="member-button secondary" type="button" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages}{total !== undefined ? ` · ${total} ${noun}` : ''}</span>
      <button className="member-button secondary" type="button" disabled={page >= pages || busy} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}

// Inline save / action feedback that stays next to the button pressed.
export function SaveStatus({ status }) {
  if (!status?.text) return null;
  return <p className={`admin-save-status is-${status.tone || 'blue'}`} role={status.tone === 'red' ? 'alert' : 'status'}>{status.text}</p>;
}

// Small, consistent line icons for the team area menu and cards.
const iconPaths = {
  home: 'M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  alert: 'M12 3 2 20h20L12 3zm0 6v5m0 3v.5',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6m13 9v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8',
  barcode: 'M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  cart: 'M3 4h2l2.5 11h11L21 8H7M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2m9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2',
  leaf: 'M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8-3 2-1-2-4-2 .5-1.5-1.5L17 4h-4l-1 2-2-.5L8.5 7 7 6.5 5 10l2 1v2l-2 1 2 4 2-.5 1.5 1.5L10 20h4l.5-2 1.5-1.5 2 .5 2-4-2-1z',
  chevron: 'm9 6 6 6-6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  collapse: 'M15 6l-6 6 6 6',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
};
export function Icon({ name, size = 20 }) {
  return (
    <svg className="admin-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={iconPaths[name] || iconPaths.home} />
    </svg>
  );
}

// Accessible confirmation window for sensitive actions. Fits small screens
// (including with the keyboard open) and keeps its buttons reachable.
export function ConfirmDialog({ title, children, confirmLabel = 'Confirm', danger = false, busy = false, onConfirm, onCancel }) {
  const panel = useRef(null);
  useEffect(() => { panel.current?.focus(); }, []);
  return (
    <div className="admin-dialog" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <div className="admin-dialog__panel" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" tabIndex={-1} ref={panel}
        onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onCancel(); }}>
        <h2 id="confirm-dialog-title">{title}</h2>
        <div className="admin-dialog__body">{children}</div>
        <div className="card-actions admin-dialog__actions">
          <button className={`member-button${danger ? ' danger' : ''}`} type="button" disabled={busy} onClick={onConfirm}>{busy ? 'Working…' : confirmLabel}</button>
          <button className="member-button secondary" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Two-step reminder sending: the server first says who would receive the
 * email and who is excluded (and why), the admin confirms, then the server
 * checks everything again and reports each result.
 */
export function ReminderDialog({ type, members, onClose, onSent }) {
  const [state, setState] = useState({ step: 'loading', preview: null, result: null, error: '' });
  const dialog = useRef(null);
  const template = reminderTemplates[type];

  useEffect(() => {
    dialog.current?.focus();
    postJson('/api/admin/members', { action: 'preview_reminders', type, members })
      .then((response) => readJson(response, 'The reminder could not be prepared.'))
      .then((preview) => setState({ step: 'confirm', preview, result: null, error: '' }))
      .catch((error) => setState({ step: 'error', preview: null, result: null, error: error.message }));
  }, [type, members]);

  const send = async () => {
    setState((current) => ({ ...current, step: 'sending' }));
    try {
      const result = await readJson(await postJson('/api/admin/members', { action: 'send_reminders', type, members, confirm: true }), 'The reminders could not be sent.');
      setState((current) => ({ ...current, step: 'done', result }));
      onSent?.(result);
    } catch (error) {
      setState((current) => ({ ...current, step: 'confirm', error: error.message }));
    }
  };

  const { preview, result } = state;
  return (
    <div className="admin-dialog" role="presentation" onClick={(event) => { if (event.target === event.currentTarget && state.step !== 'sending') onClose(); }}>
      <div className="admin-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="reminder-dialog-title" tabIndex={-1} ref={dialog}
        onKeyDown={(event) => { if (event.key === 'Escape' && state.step !== 'sending') onClose(); }}>
        <h2 id="reminder-dialog-title">{template.label}</h2>
        {state.step === 'loading' && <p role="status">Checking who can receive this reminder…</p>}
        {state.step === 'error' && <p className="onboarding-error" role="alert">{state.error}</p>}
        {preview && state.step !== 'done' && (
          <>
            <dl className="submission-meta">
              <div><dt>Selected</dt><dd>{preview.selected}</dd></div>
              <div><dt>Will receive it</dt><dd><strong>{preview.eligible.length}</strong></dd></div>
              <div><dt>Excluded</dt><dd>{preview.excluded.length}</dd></div>
              <div><dt>Email template</dt><dd>“{preview.template.subject}”</dd></div>
            </dl>
            {preview.excluded.length > 0 && (
              <details className="admin-dialog__details">
                <summary>Why {preview.excluded.length} {preview.excluded.length === 1 ? 'member is' : 'members are'} excluded</summary>
                <ul>{Object.entries(preview.excludedReasons).map(([reason, total]) => <li key={reason}>{reason}: {total}</li>)}</ul>
                <ul className="admin-dialog__names">{preview.excluded.map((item) => <li key={item.id}>{item.name} — {item.reason}</li>)}</ul>
              </details>
            )}
            {!preview.deliveryConfigured && <p className="dashboard-note">Email delivery is not configured yet, so reminders are queued and only sent once it is. Queued reminders expire after 7 days rather than being sent late.</p>}
            <p className="settings-note">Reminders contain no answers or scores. Each member gets at most one check-in reminder per week and at most 3 welcome or onboarding reminders, {preview.gapDays} days apart.</p>
            {state.error && <p className="onboarding-error" role="alert">{state.error}</p>}
          </>
        )}
        {state.step === 'done' && result && (
          <>
            <p role="status"><strong>{result.emailDelivery ? `${result.sent} accepted by the email provider` : `${result.queued} queued`}</strong>{result.failed ? ` · ${result.failed} failed` : ''} · {result.skipped} not sent.</p>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Member</th><th>Result</th><th>Detail</th></tr></thead>
                <tbody>{result.results.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td><StatusPill tone={{ sent: 'blue', queued: 'amber', failed: 'red' }[item.outcome] || 'grey'}>{outcomeLabels[item.outcome] || item.outcome}</StatusPill></td>
                    <td>{item.reason || '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}
        <div className="card-actions">
          {state.step === 'done' || state.step === 'error'
            ? <button className="member-button" type="button" onClick={onClose}>Close</button>
            : (
              <>
                <button className="member-button" type="button" disabled={state.step !== 'confirm' || !preview?.eligible.length} onClick={send}>
                  {state.step === 'sending' ? 'Sending…' : `Send to ${preview?.eligible.length ?? 0} ${preview?.eligible.length === 1 ? 'member' : 'members'}`}
                </button>
                <button className="member-button secondary" type="button" disabled={state.step === 'sending'} onClick={onClose}>Cancel</button>
              </>
            )}
        </div>
      </div>
    </div>
  );
}
