import { HEADER_ROW, SheetError } from './sheet.mjs';
import { accessToken, connectionStatus } from './google-access.mjs';

// Reads one tab of one spreadsheet through the Google Sheets API. It can only
// read, and only ever asks for the saved Sheet ID.

const TIMEOUT_MS = 12000;
// Every step of one read has to finish inside this, well within the lease.
const WHOLE_READ_MS = 30000;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function get(url, token, whole) {
  for (let attempt = 0; ; attempt += 1) {
    let response;
    try {
      response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.any([whole, AbortSignal.timeout(TIMEOUT_MS)]), redirect: 'error' });
      if (response.ok) return await response.json();
    } catch {
      throw new SheetError('TIMEOUT', 'Google did not answer in time. The last good copy is still in use. Try again in a minute.');
    }
    if ((response.status === 429 || response.status >= 500) && attempt === 0) { await wait(1200); continue; }
    const body = await response.json().catch(() => null);
    const disabled = JSON.stringify(body?.error?.details || '').includes('SERVICE_DISABLED');
    if (disabled) throw new SheetError('API_OFF', 'The Google Sheets API is not switched on in the Google Cloud project.');
    if (response.status === 401 || response.status === 403) throw new SheetError('NO_ACCESS', 'The connected Google account cannot open this sheet. Share the sheet with it as a Viewer, then try again.');
    if (response.status === 404) throw new SheetError('NOT_FOUND', 'No spreadsheet was found for the saved Sheet ID.');
    if (response.status === 400) throw new SheetError('TAB', 'The named tab could not be read. Check the tab name.');
    if (response.status === 429) throw new SheetError('BUSY', 'Google is limiting requests. The last good copy is still in use. Try again in a minute.');
    throw new SheetError('GOOGLE', 'Google could not complete the request. The last good copy is still in use.');
  }
}

const address = (id) => `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
const openTab = async ({ id, tab }, token, whole) => {
  const info = await get(`${address(id)}?fields=sheets.properties(sheetId,title)`, token, whole);
  if (!(info.sheets || []).some((sheet) => sheet.properties?.title === tab && sheet.properties?.sheetId === 0)) {
    throw new SheetError('TAB', `The first tab of this spreadsheet is not called “${tab}”. Nothing was changed.`);
  }
};

export const sheetClient = {
  status: connectionStatus,

  // Checks that a newly approved account can open the sheet, before it replaces
  // a connection that works.
  check: (config, token) => openTab(config, token, AbortSignal.timeout(WHOLE_READ_MS)),

  // Returns rows from the header row down, however many there are.
  async read({ id, tab }) {
    const whole = AbortSignal.timeout(WHOLE_READ_MS);
    const token = await accessToken(AbortSignal.any([whole, AbortSignal.timeout(TIMEOUT_MS)]));
    await openTab({ id, tab }, token, whole);
    const range = `'${tab.replaceAll("'", "''")}'!A${HEADER_ROW}:AZ`;
    const data = await get(`${address(id)}/values/${encodeURIComponent(range)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`, token, whole);
    return data.values || [];
  },
};
