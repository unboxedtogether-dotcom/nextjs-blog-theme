// The Knowledge Challenge: connecting Google and keeping access renewed.
// Google is played by a small stand-in; no real account or sheet is contacted.
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { browser, level, origin, preview, row, sheet, signInAs, start, team, teammate } from './support/knowledge.mjs';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const CALLBACK = `${origin}/api/admin/knowledge-challenge/google/callback`;
const SHEET_ID = 'FAKE-sheet-id-for-tests-0123456789';
const settings = { KC_GOOGLE_OAUTH_CLIENT_ID: '123-fake.apps.googleusercontent.com', KC_GOOGLE_OAUTH_CLIENT_SECRET: 'FAKE-client-secret', KC_GOOGLE_OAUTH_REDIRECT_URI: CALLBACK, KC_GOOGLE_TOKEN_KEY: randomBytes(32).toString('base64') };
const secrets = ['FAKE-client-secret', 'refresh-one', 'refresh-two', 'access-', SHEET_ID, settings.KC_GOOGLE_TOKEN_KEY];

describe('connecting Google', () => {
  let env;
  let owner;
  let callback;
  let access;
  let google;
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const realInfo = console.info;
  const logged = [];

  // Google, for these tests: one code, tokens that renew, and one sheet.
  const reset = () => { google = { calls: [], given: {}, tokenError: null, sheetStatus: 200, rows: sheet(level(1, 20)), refresh: 'refresh-one', live: new Set(['refresh-one', 'refresh-two']), renewals: 0 }; };
  const stand = async (input, init = {}) => {
    const url = new URL(String(input));
    google.calls.push(`${url.hostname}${url.pathname}`);
    assert.equal(init.redirect, 'error');
    if (url.href === 'https://oauth2.googleapis.com/token') {
      const form = Object.fromEntries(init.body);
      google.form = form;
      if (google.tokenError) return Response.json({ error: google.tokenError, error_description: 'private detail' }, { status: google.tokenError === 'down' ? 503 : 400 });
      assert.equal(form.client_secret, 'FAKE-client-secret');
      if (form.grant_type === 'authorization_code') {
        assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'), google.challenge, 'PKCE matches');
        assert.equal(form.redirect_uri, CALLBACK);
        return Response.json({ access_token: 'access-first', refresh_token: google.refresh, scope: SCOPE, expires_in: 3599, token_type: 'Bearer', ...google.given });
      }
      if (!google.live.has(form.refresh_token)) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      google.renewals += 1;
      return Response.json({ access_token: `access-${google.renewals}`, expires_in: 3599, scope: SCOPE, ...google.renewed });
    }
    if (url.href === 'https://oauth2.googleapis.com/revoke') { google.live.delete(init.body.get('token')); return Response.json({}); }
    assert.equal(url.hostname, 'sheets.googleapis.com');
    assert.equal(init.method, undefined, 'the sheet is only ever read');
    assert.match(init.headers.Authorization, /^Bearer access-/);
    assert.ok(url.pathname.startsWith(`/v4/spreadsheets/${SHEET_ID}`), 'only the saved sheet is opened');
    if (google.sheetStatus !== 200) return Response.json({ error: { message: 'private detail' } }, { status: google.sheetStatus });
    if (url.pathname.includes('/values/')) { assert.match(decodeURIComponent(url.pathname), /'Sheet1'!A4:AZ$/); return Response.json({ values: google.rows }); }
    return Response.json({ sheets: [{ properties: { sheetId: 0, title: google.tab || 'Sheet1' } }] });
  };

  const begin = async (person = owner) => {
    const result = await person.admin('POST', { action: 'google_connect' });
    if (result.status !== 200) return result;
    const address = new URL(result.body.url);
    google.challenge = address.searchParams.get('code_challenge');
    return { ...result, address, state: address.searchParams.get('state'), cookie: result.headers.get('set-cookie') };
  };
  const arrive = async (started, { user = team, context = preview, cookie = started.cookie?.split(';')[0], query = {}, host = origin } = {}) => {
    signInAs(user);
    const response = await callback(new Request(`${host}/api/admin/knowledge-challenge/google/callback?${new URLSearchParams({ state: started.state, code: 'one-time-code', scope: SCOPE, ...query })}`, { headers: cookie ? { cookie } : {} }), context);
    return { status: response.status, outcome: new URL(response.headers.get('location') || '/', origin).searchParams.get('google'), headers: response.headers };
  };
  const connect = async () => arrive(await begin());
  const connection = async () => (await env.client.query('SELECT * FROM kc_google_connection')).rows[0];
  const due = () => env.client.query("UPDATE kc_sync_state SET last_attempt_at = NOW() - INTERVAL '10 minutes' WHERE bank = 'sheet'");
  const eligible = async () => (await env.client.query("SELECT COUNT(*)::int AS n FROM kc_questions WHERE bank = 'sheet' AND eligible")).rows[0].n;

  before(async () => {
    env = await start();
    owner = browser(env, team);
    callback = (await import('../netlify/functions/knowledge-google-callback.mjs')).default;
    access = await import('../netlify/functions/_shared/knowledge/google-access.mjs');
    globalThis.fetch = stand;
    console.error = (...parts) => logged.push(parts.join(' '));
    console.info = console.error;
  });
  beforeEach(async () => {
    reset();
    Object.assign(process.env, settings, { KC_SHEET_ID: SHEET_ID });
    await env.client.query('DELETE FROM kc_google_connection');
    await env.client.query('DELETE FROM kc_google_sign_ins');
  });
  after(async () => {
    globalThis.fetch = realFetch;
    console.error = realError;
    console.info = realInfo;
    for (const name of [...Object.keys(settings), 'KC_SHEET_ID']) delete process.env[name];
    await env?.stop();
  });

  test('missing and malformed settings are named, never shown', async () => {
    delete process.env.KC_GOOGLE_TOKEN_KEY;
    assert.deepEqual((await owner.admin()).body.config.google.missing, ['KC_GOOGLE_TOKEN_KEY']);
    assert.equal((await owner.admin('POST', { action: 'google_connect' })).status, 422);
    for (const [name, wrong] of [['KC_GOOGLE_TOKEN_KEY', 'too-short'], ['KC_GOOGLE_TOKEN_KEY', 'change-me-'.repeat(6)], ['KC_GOOGLE_OAUTH_REDIRECT_URI', `${CALLBACK}/`], ['KC_GOOGLE_OAUTH_REDIRECT_URI', CALLBACK.replace('https', 'http')], ['KC_GOOGLE_OAUTH_CLIENT_ID', 'WRONG-VALUE']]) {
      Object.assign(process.env, settings, { [name]: wrong });
      const panel = await owner.admin();
      assert.deepEqual([panel.body.config.google.state, panel.body.config.google.invalid], ['invalid', [name]]);
      assert.ok(!panel.text.includes(wrong));
    }
  });

  test('the request to Google asks for read-only access and nothing else', async () => {
    const { address, cookie, text } = await begin();
    const asked = Object.fromEntries(address.searchParams);
    assert.equal(address.origin + address.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.deepEqual([asked.scope, asked.redirect_uri, asked.response_type, asked.access_type, asked.code_challenge_method, asked.include_granted_scopes], [SCOPE, CALLBACK, 'code', 'offline', 'S256', 'false']);
    assert.match(cookie, /^kc_google_sign_in=[\w-]{64}; Path=\/api\/admin\/knowledge-challenge\/google\/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
    for (const secret of secrets) assert.ok(!text.includes(secret), secret);
    const stored = (await env.client.query('SELECT * FROM kc_google_sign_ins')).rows;
    assert.equal(stored.length, 1);
    assert.ok(!JSON.stringify(stored).includes(asked.state), 'only a fingerprint of the state is kept');
  });

  test('only an owner can connect, finish connecting or disconnect', async () => {
    const helper = browser(env, teammate);
    for (const action of ['google_connect', 'google_disconnect']) assert.equal((await helper.admin('POST', { action })).status, 403);
    assert.equal((await browser(env, null).admin('POST', { action: 'google_connect' })).status, 401);
    const started = await begin();
    assert.equal((await arrive(started, { user: teammate })).outcome, 'owner');
    assert.equal((await arrive(started, { user: null })).outcome, 'signed_out');
    assert.equal(google.calls.length, 0);
    assert.equal(await connection(), undefined);
  });

  test('an owner connects, and the sheet is read straight away', async () => {
    const result = await connect();
    assert.deepEqual([result.status, result.outcome], [303, 'synced']);
    assert.equal(result.headers.get('referrer-policy'), 'no-referrer');
    assert.match(result.headers.get('set-cookie'), /^kc_google_sign_in=; .*Max-Age=0/);
    const panel = await owner.admin();
    assert.deepEqual([panel.body.status, panel.body.config.google.state, panel.body.totals.approved], ['connected', 'ready', 20]);
    for (const secret of [...secrets, 'SECRET-EXPLANATION', 'PRIVATE-NOTE']) assert.ok(!panel.text.includes(secret), secret);
    const saved = await connection();
    assert.match(saved.secret, /^v1\./);
    assert.ok(!JSON.stringify(saved).includes('refresh-one'), 'the stored token is encrypted');
    const audit = (await env.client.query("SELECT admin_user_id FROM questionnaire_admin_access_log WHERE action = 'connect_google_sheet'")).rows;
    assert.deepEqual(audit, [{ admin_user_id: team.sub }]);
  });

  test('a forged, reused, late or borrowed reply is refused before Google is asked', async () => {
    const started = await begin();
    assert.equal((await arrive({ ...started, state: randomBytes(32).toString('base64url') })).outcome, 'expired', 'unknown state');
    assert.equal((await arrive({ ...started, state: '' })).outcome, 'expired', 'no state');
    assert.equal((await arrive(started, { cookie: '' })).outcome, 'expired', 'another browser');
    assert.equal((await arrive(started)).outcome, 'expired', 'a refused state cannot be tried again');
    const other = await begin();
    assert.equal((await arrive(other, { cookie: `kc_google_sign_in=${'x'.repeat(64)}` })).outcome, 'expired', 'someone else’s cookie');
    const late = await begin();
    await env.client.query("UPDATE kc_google_sign_ins SET expires_at = NOW() - INTERVAL '1 second'");
    assert.equal((await arrive(late)).outcome, 'expired', 'after ten minutes');
    assert.equal(google.calls.length, 0);
    const good = await begin();
    assert.equal((await arrive(good)).outcome, 'synced');
    assert.equal((await arrive(good)).outcome, 'expired', 'used once');
  });

  test('cancelling, or giving the wrong access, saves nothing', async () => {
    assert.equal((await arrive(await begin(), { query: { error: 'access_denied' } })).outcome, 'cancelled');
    assert.equal((await arrive(await begin(), { query: { error: '<script>' } })).outcome, 'failed');
    for (const scope of ['', `${SCOPE} https://www.googleapis.com/auth/drive`, 'https://www.googleapis.com/auth/spreadsheets']) { google.given = { scope }; assert.equal((await connect()).outcome, 'scope', scope); }
    google.given = { refresh_token: undefined };
    assert.equal((await connect()).outcome, 'failed');
    google.given = {}; google.tokenError = 'invalid_client';
    assert.equal((await connect()).outcome, 'client');
    assert.equal(await connection(), undefined);
  });

  test('an account that cannot open the sheet never replaces one that can', async () => {
    await connect();
    const before = await connection();
    google.refresh = 'refresh-two'; google.sheetStatus = 403;
    assert.equal((await connect()).outcome, 'no_access');
    assert.deepEqual(await connection(), before);
  });

  test('access is renewed for every read, and a replaced token is kept', async () => {
    await connect();
    const before = await connection();
    google.renewed = { refresh_token: 'refresh-two' };
    await due();
    await env.bank.refreshSheet();
    assert.equal(google.form.refresh_token, 'refresh-one');
    const after = await connection();
    assert.notEqual(after.secret, before.secret);
    assert.ok(after.renewed_at > before.renewed_at);
    await due();
    await env.bank.refreshSheet();
    assert.equal(google.form.refresh_token, 'refresh-two');
  });

  test('the sheet is read again by itself once the copy is five minutes old', async () => {
    await connect();
    google.rows = sheet(level(1, 20), [row(1, 21)]);
    await owner.get('summary', { bank: 'approved' });
    assert.equal(await eligible(), 20, 'not yet due');
    await due();
    await owner.get('summary', { bank: 'approved' });
    assert.equal(await eligible(), 21);
  });

  test('trouble at Google keeps the questions and the connection', async () => {
    await connect();
    const kept = await eligible();
    google.tokenError = 'down';
    await due();
    const result = await owner.admin('POST', { action: 'sync' });
    assert.equal(result.status, 502);
    assert.ok(!result.text.includes('private detail'));
    assert.deepEqual([result.body.status.status, result.body.status.config.google.state, await eligible()], ['error', 'ready', kept]);
    google.tokenError = null; google.sheetStatus = 403;
    await due();
    assert.match((await owner.admin('POST', { action: 'sync' })).body.error, /Viewer/);
    google.sheetStatus = 200;
    await due();
    assert.equal((await owner.admin('POST', { action: 'sync' })).body.status.status, 'connected');
  });

  test('when access ends the panel says so, Google is left alone, and the questions stay', async () => {
    await connect();
    const kept = await eligible();
    google.live.clear();
    await due();
    assert.match((await owner.admin('POST', { action: 'sync' })).body.error, /connect Google again/);
    const calls = google.calls.length;
    await due();
    const panel = (await owner.admin()).body;
    assert.deepEqual([panel.status, panel.config.google.state, await eligible(), google.calls.length], ['reconnect', 'reconnect', kept, calls]);
    google.live.add('refresh-two'); google.refresh = 'refresh-two';
    assert.equal((await connect()).outcome, 'synced');
    assert.equal((await owner.admin()).body.status, 'connected');
  });

  test('a fixed end date from Google is shown', async () => {
    google.given = { refresh_token_expires_in: 604799 };
    await connect();
    const days = (new Date((await owner.admin()).body.config.google.expiresAt) - Date.now()) / 86400000;
    assert.ok(days > 6.9 && days < 7);
  });

  test('disconnecting cancels the access at Google and keeps the questions', async () => {
    await connect();
    const kept = await eligible();
    const result = await owner.admin('POST', { action: 'google_disconnect' });
    assert.equal(result.status, 200);
    assert.ok(!google.live.has('refresh-one'));
    assert.equal(await connection(), undefined);
    assert.deepEqual([result.body.status.status, await eligible()], ['not_connected', kept]);
  });

  test('a stored token cannot be opened by another key, client or site, or if altered', () => {
    const config = { clientId: settings.KC_GOOGLE_OAUTH_CLIENT_ID, redirectUri: CALLBACK, key: settings.KC_GOOGLE_TOKEN_KEY };
    const sealed = access.seal('refresh-one', config);
    assert.equal(access.unseal(sealed, config), 'refresh-one');
    assert.notEqual(access.seal('refresh-one', config), sealed, 'never the same twice');
    assert.equal(access.unseal(sealed, { ...config, key: randomBytes(32).toString('base64') }), null);
    assert.equal(access.unseal(sealed, { ...config, clientId: 'other.apps.googleusercontent.com' }), null);
    assert.equal(access.unseal(sealed, { ...config, redirectUri: CALLBACK.replace(origin, 'https://unboxedtogether.com') }), null, 'preview and live are separate');
    const parts = sealed.split('.');
    parts[3] = `${parts[3][0] === 'A' ? 'B' : 'A'}${parts[3].slice(1)}`;
    assert.equal(access.unseal(parts.join('.'), config), null);
    assert.equal(access.unseal('rubbish', config), null);
  });

  test('the live site refuses, and so does a preview at another address', async () => {
    const live = { deploy: { context: 'production', id: 'live', published: true } };
    assert.equal((await owner.admin('POST', { action: 'google_connect' }, live)).status, 404);
    const started = await begin();
    assert.equal((await arrive(started, { context: live })).status, 404);
    assert.equal((await arrive(started, { host: 'https://unboxedtogether.com' })).status, 404);
    process.env.KC_GOOGLE_OAUTH_REDIRECT_URI = CALLBACK.replace(origin, 'https://deploy-preview-2--knowledge.test');
    const elsewhere = await owner.admin('POST', { action: 'google_connect' });
    assert.equal(elsewhere.status, 422);
    assert.match(elsewhere.body.error, /deploy-preview-2--knowledge\.test/);
  });

  test('a fault of our own still returns to the team area with a message', async () => {
    const started = await begin();
    await env.client.query('ALTER TABLE kc_google_sign_ins RENAME TO kc_google_sign_ins_away');
    try {
      const result = await arrive(started);
      assert.deepEqual([result.status, result.outcome], [303, 'failed']);
    } finally { await env.client.query('ALTER TABLE kc_google_sign_ins_away RENAME TO kc_google_sign_ins'); }
  });

  // Netlify works out addresses by reading the files, not running them, so an
  // imported name passes every other test and is a 404 once deployed.
  test('every function’s address is written out in full, and the callback’s matches', async () => {
    const folder = new URL('../netlify/functions/', import.meta.url);
    for (const name of readdirSync(folder).filter((file) => file.endsWith('.mjs'))) {
      const [, settings] = readFileSync(new URL(name, folder), 'utf8').split(/export const config *= */);
      // Identity’s event handler is called by name, so it has no address.
      if (name === 'identity.mjs') assert.equal(settings, undefined);
      else assert.match(settings || '', /^\{\s*(?:path|schedule): *(?:\[\s*)?['"]/, name);
    }
    assert.equal((await import('../netlify/functions/knowledge-google-callback.mjs')).config.path, access.CALLBACK_PATH);
  });

  test('nothing private was written to the log', () => {
    for (const secret of [...secrets, 'private detail', 'one-time-code']) assert.ok(!logged.join('\n').includes(secret), secret);
  });
});
