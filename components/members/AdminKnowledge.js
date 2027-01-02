import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import BrandLoader from '../BrandLoader';
import { CATEGORIES } from '../../utils/knowledge/config.mjs';
import { chooseView } from '../../utils/knowledge/client';
import { ConfirmDialog, Icon, SaveStatus, StatusPill, postJson, useAdminData } from './AdminUi';

const url = '/api/admin/knowledge-challenge';
const ukTime = (value) => (value ? `${new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })} UK time` : 'Never');
const labels = {
  connected: ['green', 'Google Sheet connected and read'], error: ['red', 'Google Sheet: last read failed'], ready_to_test: ['amber', 'Google Sheet set up, not read yet'], not_connected: ['grey', 'Google Sheet not connected'], reconnect: ['red', 'Google access has ended'],
};
const googleLabels = { ready: 'Connected, read-only', not_connected: 'Not connected', reconnect: 'Needs connecting again', missing: 'Waiting for settings in Netlify', invalid: 'A setting in Netlify needs correcting' };
// What happened at Google, as sent back in the address. Anything else is ignored.
const outcomes = {
  synced: ['green', 'Google is connected and the sheet has been read.'],
  connected: ['blue', 'Google is connected. The sheet has not been read yet, so check the details below.'],
  cancelled: ['amber', 'Google was not connected because the request was cancelled.'],
  expired: ['red', 'That sign-in was too old or had already been used. Choose Connect Google again.'],
  signed_out: ['red', 'Your session here ended while you were at Google. Choose Connect Google again.'],
  owner: ['red', 'Only an owner can connect Google.'],
  scope: ['red', 'Google did not give read-only access to spreadsheets. Try again, and tick the spreadsheets box if Google shows one.'],
  no_access: ['red', 'That Google account cannot open the question sheet, so it was not connected. Share the sheet with it as a Viewer, or choose the right account.'],
  not_found: ['red', 'No spreadsheet was found for the saved Sheet ID, so Google was not connected.'],
  tab: ['red', 'The first tab of the sheet does not have the saved tab name, so Google was not connected.'],
  client: ['red', 'Google did not accept the client ID and client secret saved in Netlify.'],
  redirect: ['red', 'The redirect address in Netlify does not match the one saved in Google Cloud.'],
  policy: ['red', 'Your Google organisation’s settings do not allow this connection. A Google Workspace administrator needs to trust the app.'],
  api_off: ['red', 'The Google Sheets API is not switched on in the Google Cloud project.'],
  failed: ['red', 'Google could not be connected. Please try again.'],
};
const decisionLabel = (value) => value.replace('_', ' ');

// The sync panel: is the sheet connected, what is in it, and what needs
// fixing. It shows row numbers, question IDs and counts, never the questions.
export default function AdminKnowledge() {
  const loaded = useAdminData(url);
  const [fresh, setFresh] = useState(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [checked, setChecked] = useState(false);
  const [sheet, setSheet] = useState('');
  const [tab, setTab] = useState('Sheet1');
  const [leaving, setLeaving] = useState(false);
  const file = useRef(null);
  useEffect(() => {
    const address = new URL(window.location.href);
    const outcome = address.searchParams.get('google');
    if (!outcome) return;
    if (Object.hasOwn(outcomes, outcome)) setNote({ tone: outcomes[outcome][0], text: outcomes[outcome][1] });
    address.searchParams.delete('google');
    window.history.replaceState(window.history.state, '', `${address.pathname}${address.search}`);
  }, []);
  const data = fresh || loaded.data;
  if (!data) return loaded.error ? <p className="onboarding-error" role="alert">{loaded.error}</p> : <BrandLoader label="Checking the question sheet…" />;
  const owner = data.role === 'owner';
  const { google } = data.config;
  const canConnect = ['ready', 'not_connected', 'reconnect'].includes(google.state);

  const run = async (name, body) => {
    setBusy(name); setNote(null);
    try {
      const response = await postJson(url, body);
      const result = await response.json().catch(() => ({}));
      if (result.status) setFresh(result.status);
      if (!response.ok) throw new Error(result.error || 'That could not be completed. Please try again.');
      setNote({ tone: 'green', text: result.message });
      return true;
    } catch (error) { setNote({ tone: 'red', text: error.message }); return false; } finally { setBusy(''); }
  };
  // Google's own page takes over from here and sends the owner back afterwards.
  const connect = async () => {
    setBusy('connect'); setNote(null);
    try {
      const response = await postJson(url, { action: 'google_connect' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.url?.startsWith('https://accounts.google.com/')) throw new Error(result.error || 'Google could not be opened. Please try again.');
      window.location.assign(result.url);
    } catch (error) { setNote({ tone: 'red', text: error.message }); setBusy(''); }
  };
  const upload = async () => {
    const chosen = file.current?.files?.[0];
    if (!chosen) { setNote({ tone: 'red', text: 'Choose the CSV file first.' }); return; }
    if (await run('import', { action: 'import_csv', csv: await chosen.text() })) file.current.value = '';
  };
  const [tone, label] = labels[data.status];
  const report = data.report || {};
  const source = { google: 'Live Google Sheet', csv: 'Offline copy (not live)' }[data.mode] || 'None yet';
  return (
    <section className="profile-panel kc-admin">
      <div className="admin-panel-head">
        <h2>Knowledge Challenge questions</h2>
        <div className="card-actions">
          <button className="member-button" type="button" disabled={Boolean(busy)} onClick={() => run('sync', { action: 'sync' })}><Icon name="refresh" size={18} /> {busy === 'sync' ? 'Reading the sheet…' : 'Sync now'}</button>
          <Link className="member-button secondary" href="/knowledge-challenge" onClick={() => chooseView({ bank: 'draft', view: 'member' })}>Test draft questions</Link>
        </div>
      </div>
      <p><StatusPill tone={tone}>{label}</StatusPill>{data.mode === 'csv' && <> <StatusPill tone="amber">Using an offline copy</StatusPill></>}</p>
      <SaveStatus status={note} />
      {data.lastError && <p className="onboarding-error" role="alert">{data.lastError}{data.lastSuccessAt ? ' The last good copy is still in use.' : ''}</p>}
      {data.stale && !data.lastError && <p className="dashboard-note">This copy is more than 30 minutes old. Choose Sync now for the latest.</p>}
      <dl className="submission-meta">
        <div><dt>Last successful read</dt><dd>{ukTime(data.lastSuccessAt)}</dd></div>
        <div><dt>Last attempt</dt><dd>{ukTime(data.lastAttemptAt)}</dd></div>
        <div><dt>Source</dt><dd>{source}</dd></div>
        <div><dt>Questions in the sheet</dt><dd>{data.totals.rows}</dd></div>
        <div><dt>Approved and ready</dt><dd>{data.totals.approved}</dd></div>
        <div><dt>Not yet approved</dt><dd>{data.totals.drafts}</dd></div>
        <div><dt>Rows to fix</dt><dd>{report.invalid || 0}</dd></div>
        <div><dt>Waiting for another check</dt><dd>{data.totals.needsReview}</dd></div>
        <div><dt>Changes in the last read</dt><dd>{report.rows ? `${report.added} added, ${report.revised} revised, ${report.withdrawn} taken out of play` : '—'}</dd></div>
      </dl>

      {data.review.length > 0 && <>
        <h3>Changed after approval</h3>
        <p>The wording of these changed while all three decisions still said Approved, so they are paused. Read the new wording in the sheet, check all three decisions again, then confirm.</p>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Row</th><th>Question ID</th><th>Decisions</th><th>Action</th></tr></thead><tbody>{data.review.map((item) => (
          <tr key={item.id}><td>{item.row}</td><td>{item.id}</td><td>Lee {decisionLabel(item.decisions.lee)}, Trisha {decisionLabel(item.decisions.trisha)}, Status {decisionLabel(item.decisions.status)}</td>
            <td><button type="button" className="member-button secondary" disabled={!item.valid || Boolean(busy)} onClick={() => { setChecked(false); setConfirm(item); }}>{item.valid ? 'Confirm new wording' : 'Fix the row first'}</button></td></tr>))}</tbody></table></div>
      </>}

      {report.issues?.length > 0 && <>
        <h3>Rows to fix in the sheet</h3>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Row</th><th>Question ID</th><th>What to fix</th></tr></thead><tbody>{report.issues.map((item, index) => <tr key={index}><td>{item.row}</td><td>{item.id || 'Not usable'}</td><td>{item.level === 'warning' && 'Note: '}<strong>{item.field}</strong> {item.message}</td></tr>)}</tbody></table></div>
        {report.issueTotal > report.issues.length && <p>Showing the first {report.issues.length} of {report.issueTotal}.</p>}
      </>}

      <h3>Levels and topics</h3>
      <ul className="kc-admin__levels">{data.levels.filter((item) => item.total).map((item) => <li key={item.level}><strong>Level {item.level}: {item.name}</strong> {item.approved} approved of {item.total} in the sheet</li>)}</ul>
      {!data.totals.rows && <p>No questions have been read yet.</p>}
      <details className="admin-dialog__details">
        <summary>Topic by topic</summary>
        <p className="settings-note">Each box shows approved / in the sheet. A level opens when every topic has at least 1 approved question, or 5 for Level 10.</p>
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Level</th>{CATEGORIES.map((name) => <th key={name}>{name}</th>)}<th>Total</th></tr></thead><tbody>{data.levels.map((item) => <tr key={item.level}><td>{item.level}. {item.name}</td>{CATEGORIES.map((name) => <td key={name}>{item.approvedCategories[name]}/{item.categories[name]}</td>)}<td>{item.approved}/{item.total}</td></tr>)}</tbody></table></div>
      </details>

      <details className="admin-dialog__details" open={data.status !== 'connected'}>
        <summary>Google connection</summary>
        <dl className="submission-meta">
          <div><dt>Google account</dt><dd>{googleLabels[google.state]}</dd></div>
          {google.connectedAt && <div><dt>Connected</dt><dd>{ukTime(google.connectedAt)}</dd></div>}
          {google.renewedAt && <div><dt>Access last renewed</dt><dd>{ukTime(google.renewedAt)}</dd></div>}
          <div><dt>Sheet ID</dt><dd>{data.config.sheetSaved ? `Saved ${data.config.sheetSource === 'server' ? 'on the server' : 'in this preview'} (hidden)` : 'Not set'}</dd></div><div><dt>Tab</dt><dd>{data.config.tab}</dd></div>
        </dl>
        {google.expiresAt && <p className="dashboard-note">Google will end this access on {ukTime(google.expiresAt)}. To stop that happening, set the app’s audience to Internal in Google Cloud, then connect again.</p>}
        {google.missing.length > 0 && <p>Add these in Netlify, then redeploy this preview: {google.missing.join(', ')}.</p>}
        {google.invalid.length > 0 && <p>Check these in Netlify, then redeploy this preview: {google.invalid.join(', ')}. The value is not in the expected form.</p>}
        {!owner && <p>Only an owner can connect or disconnect Google.</p>}
        {owner && canConnect && (
          <>
            <p>Use the Google account that can view only the question sheet. It is given read-only access, and the sheet stays private.</p>
            <div className="card-actions">
              <button className={`member-button${google.state === 'ready' ? ' secondary' : ''}`} type="button" disabled={Boolean(busy)} onClick={connect}>{busy === 'connect' ? 'Opening Google…' : google.state === 'not_connected' ? 'Connect Google' : 'Connect Google again'}</button>
              {google.state !== 'not_connected' && <button className="member-button secondary" type="button" disabled={Boolean(busy)} onClick={() => setLeaving(true)}>Disconnect</button>}
            </div>
          </>
        )}
        {owner && data.config.sheetSource !== 'server' && (
          <form className="additive-member-form" onSubmit={async (event) => { event.preventDefault(); if (await run('sheet', { action: 'save_sheet', sheet, tab })) setSheet(''); }}>
            <label htmlFor="kc-sheet">Google Sheet address or ID</label><input id="kc-sheet" type="password" autoComplete="off" value={sheet} onChange={(event) => setSheet(event.target.value)} required />
            <label htmlFor="kc-tab">Tab name</label><input id="kc-tab" value={tab} onChange={(event) => setTab(event.target.value)} required />
            <button className="member-button" type="submit" disabled={Boolean(busy)}>{busy === 'sheet' ? 'Saving…' : 'Save privately'}</button>
          </form>
        )}
      </details>
      {owner && data.mode !== 'google' && (
        <details className="admin-dialog__details" open={data.status === 'not_connected'}>
          <summary>Use an offline copy until the sheet is connected</summary>
          <p>In Google Sheets open the combined Knowledge Challenge sheet, choose the Sheet1 tab, then File, Download, Comma Separated Values. Load that file here. It goes straight into this preview’s private database, through the same checks, and is marked as an offline copy. Load a new file whenever the sheet changes.</p>
          <p><label htmlFor="kc-csv">Sheet1 as a CSV file</label><br /><input id="kc-csv" ref={file} type="file" accept=".csv,text/csv" /></p>
          <button className="member-button" type="button" disabled={Boolean(busy)} onClick={upload}>{busy === 'import' ? 'Checking every row…' : 'Load offline copy'}</button>
        </details>
      )}
      <h3>Changing a question that has been reviewed</h3>
      <p>Set its Status back to Draft first, make the change, review it again, then set Lee, Trisha and Status to Approved. Changing the wording while it still says Approved pauses the question until someone confirms it here.</p>
      <div className="card-actions"><button className="member-button secondary" type="button" disabled={Boolean(busy)} onClick={() => run('clear', { action: 'clear_drafts' })}>Clear my draft test rounds</button><Link className="member-button secondary" href="/knowledge-challenge/review">Receipt, badge and certificate samples</Link></div>

      {leaving && (
        <ConfirmDialog title="Disconnect Google?" confirmLabel="Disconnect" danger busy={busy === 'leave'} onCancel={() => setLeaving(false)} onConfirm={async () => { await run('leave', { action: 'google_disconnect' }); setLeaving(false); }}>
          <p>The sheet will no longer be read. The last good copy of the questions stays in use until Google is connected again.</p>
        </ConfirmDialog>
      )}
      {confirm && (
        <ConfirmDialog title={`Confirm ${confirm.id}`} confirmLabel="Confirm new wording" busy={busy === 'confirm'} onCancel={() => setConfirm(null)}
          onConfirm={async () => { if (!checked) { setNote({ tone: 'red', text: 'Tick the box to confirm all three decisions were checked again.' }); setConfirm(null); return; } await run('confirm', { action: 'confirm_revision', id: confirm.id, hash: confirm.hash, checked }); setConfirm(null); }}>
          <p>Only confirm if the new wording on row {confirm.row} has been read and agreed.</p>
          <p><label><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} /> Lee, Trisha and Status have each been checked again for this exact wording.</label></p>
        </ConfirmDialog>
      )}
    </section>
  );
}
