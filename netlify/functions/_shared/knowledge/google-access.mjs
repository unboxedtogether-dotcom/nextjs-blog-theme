import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { getDatabase } from '@netlify/database';
import { isLiveHost } from './gate.mjs';
import { SheetError } from './sheet.mjs';

// Read-only access to Google Sheets, approved once by an owner through Google's
// own sign-in page (OAuth 2.0 with a one-time state and PKCE).
//
// What Google gives back for long-term use, the refresh token, is encrypted
// before it is stored. It is opened only on the server, only to ask Google for
// a short-lived access token, and is never logged or sent to a browser.

export const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const CALLBACK_PATH = '/api/admin/knowledge-challenge/google/callback';
const AUTHORISE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOKE = 'https://oauth2.googleapis.com/revoke';
const SIGN_IN_MINUTES = 10;

const db = getDatabase();
const query = async (text, params = []) => (await db.pool.query(text, params)).rows;
const sha256 = (value, encoding) => createHash('sha256').update(value).digest(encoding);

// ---- Settings ---------------------------------------------------------------

const names = { clientId: 'KC_GOOGLE_OAUTH_CLIENT_ID', clientSecret: 'KC_GOOGLE_OAUTH_CLIENT_SECRET', redirectUri: 'KC_GOOGLE_OAUTH_REDIRECT_URI', key: 'KC_GOOGLE_TOKEN_KEY' };
const checks = {
  clientId: (value) => /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(value),
  clientSecret: (value) => /^\S{10,200}$/.test(value),
  redirectUri: (value) => {
    try {
      const url = new URL(value);
      return (url.protocol === 'https:' || url.hostname === 'localhost') && value === `${url.origin}${CALLBACK_PATH}`;
    } catch { return false; }
  },
  // Long and varied enough to be a generated value, not a phrase someone chose.
  key: (value) => /^\S{43,200}$/.test(value) && new Set(value).size >= 16,
};

// Which settings are missing or unusable, by name. Never their values.
export function settings() {
  const values = Object.fromEntries(Object.entries(names).map(([field, name]) => [field, (process.env[name] || '').trim()]));
  const missing = Object.keys(names).filter((field) => !values[field]).map((field) => names[field]);
  const invalid = Object.keys(names).filter((field) => values[field] && !checks[field](values[field])).map((field) => names[field]);
  return { values, missing, invalid, ready: !missing.length && !invalid.length };
}
const need = () => {
  const { values, ready } = settings();
  if (!ready) throw new SheetError('SETTINGS', 'The Google settings in Netlify are not complete.');
  return values;
};

// ---- Encryption ---------------------------------------------------------------

// The seal names the Google client and whether this is the live site, so a
// copied database row cannot be opened by the other one, even with the same key.
const label = ({ clientId, redirectUri }) => Buffer.from(`kc-google|${clientId}|${isLiveHost(new URL(redirectUri).hostname) ? 'live' : 'preview'}`);
const cipherKey = ({ key }) => Buffer.from(hkdfSync('sha256', key, '', 'kc-google-token', 32));

export function seal(text, config = need()) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(config), iv);
  cipher.setAAD(label(config));
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}

// Null if it was sealed elsewhere, with another key, or has been altered.
export function unseal(sealed, config = need()) {
  try {
    const [version, iv, tag, body] = String(sealed).split('.');
    if (version !== 'v1') return null;
    const decipher = createDecipheriv('aes-256-gcm', cipherKey(config), Buffer.from(iv, 'base64url'), { authTagLength: 16 });
    decipher.setAAD(label(config));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
  } catch { return null; }
}

// ---- Talking to Google ----------------------------------------------------------

const slow = () => new SheetError('TIMEOUT', 'Google did not answer in time. The last good copy is still in use. Try again in a minute.');

async function ask(url, fields, signal = AbortSignal.timeout(12000)) {
  let response;
  try {
    response = await fetch(url, { method: 'POST', body: new URLSearchParams(fields), headers: { Accept: 'application/json' }, redirect: 'error', signal });
  } catch { throw slow(); }
  const body = await response.json().catch(() => null) || {};
  if (response.ok) return body;
  // Only Google's fixed error codes are looked at. Nothing it says is repeated.
  const code = typeof body.error === 'string' ? body.error : '';
  if (code === 'invalid_grant') throw new SheetError('ENDED', 'Google has ended this connection. An owner needs to connect Google again.');
  if (code === 'admin_policy_enforced') throw new SheetError('POLICY', 'Your Google organisation’s settings do not allow this connection. A Google Workspace administrator needs to trust the app.');
  if (code === 'redirect_uri_mismatch') throw new SheetError('REDIRECT', 'The redirect address in Netlify does not match the one saved in Google Cloud.');
  if (code === 'invalid_client' || code === 'unauthorized_client') throw new SheetError('CLIENT', 'Google did not accept the client ID and client secret saved in Netlify.');
  if (response.status === 429 || response.status >= 500) throw new SheetError('BUSY', 'Google is busy. The last good copy is still in use. Try again in a minute.');
  throw new SheetError('GOOGLE', 'Google could not complete the request. The last good copy is still in use.');
}

// ---- Connecting -------------------------------------------------------------------

// Starts a sign-in. The browser keeps the verifier in a cookie that page code
// cannot read; the database keeps only what is needed to recognise the reply.
export async function beginSignIn(userId, requestUrl) {
  const config = need();
  const here = new URL(requestUrl).origin;
  const there = new URL(config.redirectUri).origin;
  if (here !== there) throw new SheetError('ADDRESS', `Google can only be connected from ${there}. Open the team area at that address and try again.`);
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const challenge = sha256(verifier, 'base64url');
  await query('DELETE FROM kc_google_sign_ins WHERE expires_at < NOW() OR user_id = $1', [userId]);
  await query(`INSERT INTO kc_google_sign_ins (state_hash, challenge, user_id, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '${SIGN_IN_MINUTES} minutes')`, [sha256(state, 'hex'), challenge, userId]);
  const url = `${AUTHORISE}?${new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code', scope: SCOPE, state,
    code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'false',
  })}`;
  return { url, cookie: signInCookie(verifier, SIGN_IN_MINUTES * 60) };
}
export const signInCookie = (value, seconds) => `kc_google_sign_in=${value}; Path=${CALLBACK_PATH}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const readCookie = (request) => /(?:^|;\s*)kc_google_sign_in=([A-Za-z0-9_-]{64})(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1] || null;

// True only for the same person, in the same browser, once, within ten minutes.
// Returns the verifier Google needs to release the tokens.
export async function claimSignIn(request, userId) {
  const state = new URL(request.url).searchParams.get('state') || '';
  const verifier = readCookie(request);
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) return null;
  const [row] = await query('DELETE FROM kc_google_sign_ins WHERE state_hash = $1 RETURNING challenge, user_id, expires_at > NOW() AS current', [sha256(state, 'hex')]);
  return row?.current && row.user_id === userId && verifier && sha256(verifier, 'base64url') === row.challenge ? verifier : null;
}

export async function exchangeCode(code, verifier) {
  const config = need();
  const given = await ask(TOKEN, { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri });
  // Exactly the one read-only permission: no less, and nothing more.
  if (given.scope !== SCOPE) throw new SheetError('SCOPE', 'Google did not give read-only access to spreadsheets, so nothing was saved. Try again and tick the spreadsheets box if Google shows one.');
  if (!given.refresh_token || !given.access_token) throw new SheetError('GOOGLE', 'Google did not give lasting access, so nothing was saved. Try connecting again.');
  return given;
}

export async function saveConnection(userId, given) {
  const seconds = Number(given.refresh_token_expires_in) || null;
  await query(`
    INSERT INTO kc_google_connection (secret, connected_by, renewed_at, expires_at) VALUES ($1, $2, NOW(), NOW() + $3::int * INTERVAL '1 second')
    ON CONFLICT (id) DO UPDATE SET secret = EXCLUDED.secret, connected_by = EXCLUDED.connected_by, connected_at = NOW(), renewed_at = NOW(), expires_at = EXCLUDED.expires_at, needs_reconnect = FALSE
  `, [seal(given.refresh_token), userId, seconds]);
}

// Removes the connection here and asks Google to cancel it too. Returns
// whether Google confirmed.
export async function disconnect() {
  const [row] = await query('DELETE FROM kc_google_connection RETURNING secret');
  const token = row && settings().ready ? unseal(row.secret) : null;
  if (!token) return false;
  try { await ask(REVOKE, { token }); return true; } catch (error) { return error.code === 'ENDED'; }
}

// ---- Using the connection ------------------------------------------------------------

const connection = async () => (await query('SELECT * FROM kc_google_connection'))[0] || null;

// What the admin page may know. No token, sealed or otherwise.
export async function connectionStatus() {
  const { missing, invalid, ready } = settings();
  const row = await connection();
  const state = missing.length ? 'missing' : invalid.length ? 'invalid' : !row ? 'not_connected' : row.needs_reconnect || unseal(row.secret) === null ? 'reconnect' : 'ready';
  return { state, missing, invalid, connectedAt: row && ready ? row.connected_at : null, renewedAt: row && ready ? row.renewed_at : null, expiresAt: row && ready ? row.expires_at : null };
}

// A fresh access token, good for about an hour. Asked for at each read and
// kept only for as long as that read takes.
export async function accessToken(signal) {
  const config = need();
  const row = await connection();
  const token = row && !row.needs_reconnect ? unseal(row.secret, config) : null;
  if (!token) throw new SheetError('ENDED', 'Google is not connected. An owner needs to connect Google again.');
  let given;
  try {
    given = await ask(TOKEN, { grant_type: 'refresh_token', refresh_token: token, client_id: config.clientId, client_secret: config.clientSecret }, signal);
  } catch (error) {
    // Only for the connection that was tried, in case an owner has just made a new one.
    if (error.code === 'ENDED') await query('UPDATE kc_google_connection SET needs_reconnect = TRUE WHERE secret = $1', [row.secret]);
    throw error;
  }
  if (!given.access_token) throw new SheetError('GOOGLE', 'Google could not complete the request. The last good copy is still in use.');
  const next = given.refresh_token && given.refresh_token !== token ? seal(given.refresh_token, config) : row.secret;
  await query('UPDATE kc_google_connection SET secret = $2, renewed_at = NOW() WHERE secret = $1', [row.secret, next]);
  return given.access_token;
}
