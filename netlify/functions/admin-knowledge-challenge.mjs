import { verifyRequestOrigin } from '@netlify/identity';
import { getDatabase } from '@netlify/database';
import { requireAdmin } from './_shared/admin-guard.mjs';
import { privateHandler } from './_shared/private-handler.mjs';
import { json, knowledgeEnabled, notFound } from './_shared/knowledge/gate.mjs';
import { logAdminAccess, withMemberAccess } from './_shared/member-access.mjs';
import { beginSignIn, disconnect } from './_shared/knowledge/google-access.mjs';
import { bankStatus, confirmRevision, importCsv, refreshSheet, saveSheetConfig, sheetIdFrom } from './_shared/knowledge/bank.mjs';

// The team’s control panel for the question sheet. It reports counts, row
// numbers and question IDs. It never returns a question, an answer, a review
// note, the Sheet ID or any credential.
const MAX_CSV = 4_500_000;

async function adminKnowledge(request, context) {
  if (!knowledgeEnabled(request, context)) return notFound();
  const { user, role, response } = await requireAdmin();
  if (response) return response;
  if (request.method === 'GET') {
    await refreshSheet();
    return json({ role, ...await bankStatus() });
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  verifyRequestOrigin(request);
  const body = await request.json().catch(() => ({})) || {};
  const done = async (message, extra = {}) => json({ message, ...extra, status: { role, ...await bankStatus() } });
  try {
    if (body.action === 'sync') {
      const result = await refreshSheet({ force: true });
      if (result.ok) return done(`Sheet read. ${result.report.added} added, ${result.report.revised} revised, ${result.report.withdrawn} withdrawn, ${result.report.invalid} need fixing.`);
      if (result.reason === 'not_connected') return json({ error: 'The Google Sheet is not connected. An owner needs to finish the steps under Google connection.' }, 409);
      if (result.reason) return done(result.reason === 'busy' ? 'The sheet is already being read. The figures will update in a moment.' : 'The sheet was read a few seconds ago. Wait ten seconds before trying again.');
      return json({ error: result.error, status: { role, ...await bankStatus() } }, 502);
    }
    if (body.action === 'google_connect') {
      if (role !== 'owner') return json({ error: 'Only an owner can connect Google.' }, 403);
      const { url, cookie } = await beginSignIn(user.id, request.url);
      return json({ url }, 200, { 'Set-Cookie': cookie });
    }
    if (body.action === 'google_disconnect') {
      if (role !== 'owner') return json({ error: 'Only an owner can disconnect Google.' }, 403);
      const cancelled = await disconnect();
      await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, 'disconnect_google_sheet'), 'admin');
      return done(cancelled ? 'Google is disconnected. The last good copy of the questions is still in use.' : 'Google is disconnected here, and the last good copy is still in use. Google did not confirm the cancellation, so also remove the app under “Third-party apps and services” in that Google account.');
    }
    if (body.action === 'save_sheet') {
      if (role !== 'owner') return json({ error: 'Only an owner can set the Sheet ID.' }, 403);
      if (process.env.KC_SHEET_ID) return json({ error: 'The Sheet ID is already set on the server, so it cannot be changed here.' }, 409);
      const id = sheetIdFrom(body.sheet);
      if (!id) return json({ error: 'Paste the full Google Sheet address, or just its ID.' }, 422);
      const tab = String(body.tab || 'Sheet1').trim().slice(0, 100);
      await saveSheetConfig(user.id, { id, tab });
      return done('Sheet ID saved privately in this preview.');
    }
    if (body.action === 'import_csv') {
      if (role !== 'owner') return json({ error: 'Only an owner can load an offline copy.' }, 403);
      if (typeof body.csv !== 'string' || !body.csv.trim()) return json({ error: 'Choose the CSV file first.' }, 422);
      if (body.csv.length > MAX_CSV) return json({ error: 'That file is too large. Download only Sheet1 as CSV.' }, 413);
      const report = await importCsv(body.csv);
      return done(`Offline copy loaded: ${report.rows} rows read, ${report.valid} passed the checks, ${report.invalid} need fixing. This is not a live connection.`);
    }
    if (body.action === 'confirm_revision') {
      if (body.checked !== true) return json({ error: 'Confirm that all three decisions have been checked again.' }, 422);
      await refreshSheet({ force: true });
      const result = await confirmRevision(user.id, String(body.id || ''), String(body.hash || ''));
      if (result === 'confirmed') return done(`${body.id} is confirmed and can be used.`);
      return json({ error: { not_waiting: 'That question is no longer waiting for confirmation.', changed: 'The wording has changed again. Check the newest version first.', not_approved: 'All three decisions must read Approved and the row must pass the checks.' }[result], status: { role, ...await bankStatus() } }, 409);
    }
    if (body.action === 'clear_drafts') {
      await getDatabase().sql`DELETE FROM kc_players WHERE bank = 'draft' AND user_id = ${user.id}`;
      return done('Your draft test rounds have been cleared.');
    }
    return json({ error: 'Unknown action.' }, 422);
  } catch (error) {
    if (error?.name === 'SheetError') return json({ error: error.message }, 422);
    throw error;
  }
}

export default privateHandler('Knowledge Challenge admin', adminKnowledge);

export const config = { path: '/api/admin/knowledge-challenge' };
