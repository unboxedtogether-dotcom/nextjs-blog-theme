// Full account deletion, end to end, for made-up accounts only: the real
// endpoint against a throwaway database, a throwaway file store, and local
// stand-ins for Netlify Identity and Stripe. Nothing leaves this machine.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { BlobsServer } from '@netlify/blobs/server';
import { TestDatabase } from './support/database.mjs';
import { challengeConsents } from '../utils/barcode-challenge/schedule.mjs';

const origin = 'https://deletion.test';
const secret = 'PRIVATE-DELETION-MARKER';
const person = (name) => ({ sub: randomUUID(), email: `${name}@deletion.test`, name: `Synthetic ${name}` });
const leaver = person('leaver');
const stayer = person('stayer');
const listen = (server) => new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server.address().port)); });
const reply = (response, status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(body === undefined ? undefined : JSON.stringify(body)); };

describe('full account deletion', () => {
  const accounts = new Map([leaver, stayer].map((who) => [who.sub, { id: who.sub, email: who.email, confirmed_at: new Date().toISOString(), app_metadata: { roles: ['member'] }, user_metadata: { full_name: who.name } }]));
  const stripeCalls = [];
  const failing = { identity: false, stripe: false };
  const realRequest = https.request;
  let localDb;
  let db;
  let blobs;
  let blobsFolder;
  let identityServer;
  let stripeServer;
  let identityUrl;
  let fn;
  let avatars;

  async function call(handler, who, method, url, body, sentFrom = origin) {
    globalThis.netlifyIdentityContext = { url: identityUrl, token: 'synthetic-operator', ...(who ? { user: { sub: who.sub, email: who.email, app_metadata: { roles: ['member'] }, user_metadata: { full_name: who.name } } } : {}) };
    const response = await handler(new Request(`${origin}${url}`, { method, headers: { origin: sentFrom, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }));
    const text = await response.text();
    assert.ok(response.status < 500 || failing.identity, `${response.status} ${text}`);
    return { status: response.status, text };
  }
  const remove = (who, confirmation = 'DELETE MY ACCOUNT', sentFrom = origin) => call(fn.remove, who, 'DELETE', '/api/account', { confirmation }, sentFrom);

  // Rows anywhere in the database that mention a value, by table. The large
  // public food catalogue is skipped: it has no member columns.
  async function mentions(...values) {
    const { rows: tables } = await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename !~ '^(additive|ingredient)' ORDER BY tablename");
    // One query for all tables: a round trip per table makes this test slow.
    const { rows } = await db.query(tables.map(({ tablename }) => `SELECT '${tablename}' AS name, count(*)::int AS n FROM "${tablename}" t WHERE t::text LIKE ANY($1)`).join(' UNION ALL '), [values.map((value) => `%${value}%`)]);
    return Object.fromEntries(rows.filter(({ n }) => n).map(({ name, n }) => [name, n]));
  }

  async function fill(who) {
    const ok = async (...args) => { const result = await call(...args); assert.ok(result.status < 300, `${args[3]}: ${result.text}`); return result; };
    const questionnaire = (section, answers, extra = {}) => ok(fn.questionnaire, who, 'PUT', '/api/questionnaire', { section, answers, idempotencyKey: randomUUID(), ...extra });
    await questionnaire(1, { preferredName: who.name, email: who.email, adultConfirmed: true });
    await questionnaire(2, { foodLikes: secret }, { healthConsent: true });
    await ok(fn.progress, who, 'POST', '/api/progress', { action: 'consent', consent: true });
    const answers = { sleepQuality: 3, restedAfterSleep: 2, mood: 4, managingDemands: 3, energy: 3, focus: 3, regularMeals: 5, freshMeals: 4, fruitVeg: 2, movementDays: 3, personalNote: secret };
    await ok(fn.progress, who, 'POST', '/api/progress', { action: 'submit', formType: 'baseline_wellbeing', answers, idempotencyKey: randomUUID() });
    await ok(fn.progress, who, 'POST', '/api/progress', { action: 'draft', formType: 'weekly_checkin', answers: { mood: 2, personalNote: secret } });
    await ok(fn.challenge, who, 'POST', '/api/barcode-challenge', { action: 'enrol' });
    await db.query("UPDATE challenge_participants SET start_date = CURRENT_DATE - 40, expected_completion_date = CURRENT_DATE - 11, status = 'active' WHERE user_id = $1", [who.sub]);
    for (const [kind, given] of [['intentions', { note: secret }], ['final_assessment', { learned: secret }]]) {
      await ok(fn.challenge, who, 'POST', '/api/barcode-challenge', { action: kind, answers: given, consent: true, noticeVersion: challengeConsents[kind].version });
    }
    await ok(fn.challenge, who, 'POST', '/api/barcode-challenge', { action: 'testimonial', body: `${secret} experience`, publishConsent: false });
    await db.query("INSERT INTO member_messages (user_id, topic, message, reply_email) VALUES ($1, 'other', $2, $3)", [who.sub, secret, who.email]);
    await db.query("INSERT INTO member_referrals (referrer_user_id, token, recipient_name) VALUES ($1, $2, 'Synthetic friend')", [who.sub, randomUUID().replaceAll('-', '') + 'a'.repeat(8)]);
    await db.query('INSERT INTO legacy_member_progress_checkins (user_id, sleep_score) VALUES ($1, 2)', [who.sub]);
    await db.query("INSERT INTO email_outbox (kind, to_email, user_id, payload) VALUES ('member_welcome', $1, $2, $3)", [who.email, who.sub, { firstName: who.name }]);
    // A paid order with library access, and an active membership.
    const { rows: [version] } = await db.query("SELECT id, product FROM education_versions WHERE product = '30-day-barcode-challenge-complete-guide'");
    const { rows: [price] } = await db.query('SELECT id FROM education_prices WHERE product = $1 AND NOT livemode', [version.product]);
    const { rows: [order] } = await db.query("INSERT INTO education_orders (user_id, state, paid_at) VALUES ($1, 'paid', NOW()) RETURNING id", [who.sub]);
    await db.query("INSERT INTO education_order_items (order_id, product, version_id, price_id, title, terms, amount, currency) VALUES ($1, $2, $3, $4, 'Complete Guide', 'Terms', 499, 'gbp')", [order.id, version.product, version.id, price.id]);
    await db.query('INSERT INTO education_licences (user_id, product) VALUES ($1, $2) ON CONFLICT DO NOTHING', [who.sub, version.product]);
    await db.query("INSERT INTO education_entitlements (user_id, product, source, source_ref, version_id) VALUES ($1, $2, 'purchase', $3, $4)", [who.sub, version.product, order.id, version.id]);
    const { rows: [plan] } = await db.query("SELECT id FROM membership_plan_prices WHERE plan = 'tier-1' AND NOT livemode");
    await db.query("INSERT INTO membership_stripe_customers (user_id, livemode, stripe_customer) VALUES ($1, false, $2)", [who.sub, `cus_${who.sub.slice(0, 8)}`]);
    await db.query("INSERT INTO membership_subscriptions (user_id, plan, price_id, livemode, status, stripe_subscription, started_at) VALUES ($1, 'tier-1', $2, false, 'active', $3, NOW())", [who.sub, plan.id, `sub_${who.sub.slice(0, 8)}`]);
    await avatars.store.set(avatars.key(who.sub), 'synthetic picture');
  }

  before(async () => {
    delete process.env.RESEND_API_KEY;
    process.env.STRIPE_SECRET_KEY = 'sk_test_synthetic';
    blobsFolder = await mkdtemp(path.join(tmpdir(), 'deletion-test-'));
    blobs = new BlobsServer({ directory: blobsFolder, token: 'synthetic', logger: () => {} });
    const { port } = await blobs.start();
    process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: `http://127.0.0.1:${port}`, uncachedEdgeURL: `http://127.0.0.1:${port}`, token: 'synthetic', siteID: 'synthetic' })).toString('base64');

    identityServer = http.createServer((request, response) => {
      const id = request.url.split('/').pop();
      if (request.headers.authorization !== 'Bearer synthetic-operator' || failing.identity) return reply(response, 503, { msg: 'unavailable' });
      if (!accounts.has(id)) return reply(response, 404, { msg: 'User not found' });
      if (request.method === 'DELETE') { accounts.delete(id); return reply(response, 200, {}); }
      return reply(response, 200, accounts.get(id));
    });
    identityUrl = `http://127.0.0.1:${await listen(identityServer)}`;

    stripeServer = http.createServer((request, response) => {
      stripeCalls.push(`${request.method} ${request.url}`);
      if (failing.stripe) return reply(response, 402, { error: { type: 'card_error', code: 'synthetic', message: 'declined' } });
      return reply(response, 200, { id: request.url.split('/').pop(), object: 'subscription', status: request.method === 'DELETE' ? 'canceled' : 'active' });
    });
    const stripePort = await listen(stripeServer);
    // Sends the Stripe library to the stand-in and refuses every other host.
    https.request = (options, ...rest) => {
      assert.equal(options.host, 'api.stripe.com', 'no other outside service is contacted');
      const request = http.request({ ...options, protocol: 'http:', host: '127.0.0.1', port: stripePort, agent: undefined }, ...rest);
      request.once('socket', (socket) => (socket.connecting ? socket.once('connect', () => socket.emit('secureConnect')) : socket.emit('secureConnect')));
      return request;
    };
    syncBuiltinESMExports();

    localDb = new TestDatabase();
    const url = await localDb.start();
    await localDb.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations', import.meta.url)));
    process.env.NETLIFY_DB_URL = url;
    delete process.env.NETLIFY_DATABASE_URL;
    db = new pg.Client({ connectionString: url });
    await db.connect();
    const load = async (name) => (await import(`../netlify/functions/${name}.mjs`)).default;
    fn = { member: await load('member-data'), remove: await load('delete-account'), questionnaire: await load('questionnaire'), progress: await load('progress'), challenge: await load('barcode-challenge') };
    const { avatarKey, avatarStore } = await import('../netlify/functions/_shared/avatar-store.mjs');
    avatars = { store: avatarStore(), key: avatarKey };
    await fill(leaver);
    await fill(stayer);
  });

  after(async () => {
    delete globalThis.netlifyIdentityContext;
    https.request = realRequest;
    syncBuiltinESMExports();
    await db?.end().catch(() => {});
    await localDb?.stop();
    await blobs?.stop();
    identityServer?.close();
    stripeServer?.close();
    if (blobsFolder) await rm(blobsFolder, { recursive: true, force: true });
  });

  test('deletion needs a signed-in member, the typed confirmation and this site’s own page', async () => {
    const before = await mentions(leaver.sub, leaver.email);
    assert.equal((await remove(null)).status, 401);
    assert.equal((await remove(leaver, 'delete my account')).status, 422);
    assert.equal((await remove(leaver, 'DELETE MY ACCOUNT', 'https://elsewhere.test')).status, 403);
    assert.deepEqual(await mentions(leaver.sub, leaver.email), before);
    assert.deepEqual(stripeCalls, []);
  });

  test('nothing is deleted while a paid membership cannot be cancelled', async (t) => {
    const log = t.mock.method(console, 'error', () => {}).mock;
    const before = await mentions(leaver.sub, leaver.email);
    failing.stripe = true;
    try {
      assert.equal((await remove(leaver)).status, 409);
    } finally {
      failing.stripe = false;
    }
    assert.deepEqual(await mentions(leaver.sub, leaver.email), before);
    assert.ok(accounts.has(leaver.sub));
    assert.equal(log.calls.length, 1);
    assert.ok(!JSON.stringify(log.calls.map((line) => line.arguments)).includes(leaver.email));
  });

  test('deletion can be repeated when the login could not be removed the first time', async (t) => {
    const log = t.mock.method(console, 'error', () => {}).mock;
    failing.identity = true;
    try {
      const failed = await remove(leaver);
      assert.equal(failed.status, 500);
      assert.deepEqual(log.calls.map((line) => line.arguments), [['Account deletion request failed', 'SERVICE_ERROR']]);
    } finally {
      failing.identity = false;
    }
    assert.ok(accounts.has(leaver.sub));
    assert.equal((await remove(leaver)).status, 204);
  });

  test('every record is gone except those the Privacy Policy lists', async () => {
    assert.ok(!accounts.has(leaver.sub), 'the login is removed');
    assert.equal(await avatars.store.get(avatars.key(leaver.sub)), null, 'the picture is removed');
    const subscription = `/v1/subscriptions/sub_${leaver.sub.slice(0, 8)}`;
    assert.deepEqual(stripeCalls.slice(-2), [`GET ${subscription}`, `DELETE ${subscription}`], 'billing stops, once');
    const left = await mentions(leaver.sub, leaver.email, leaver.name);
    assert.deepEqual(Object.keys(left), ['education_orders', 'member_record_events', 'membership_stripe_customers', 'membership_subscriptions']);
    const { rows } = await db.query('SELECT status FROM membership_subscriptions WHERE user_id = $1', [leaver.sub]);
    assert.deepEqual(rows, [{ status: 'canceled' }]);
  });

  test('a tab or device still signed in cannot bring the account back', async () => {
    const before = await mentions(leaver.sub, leaver.email, leaver.name);
    for (const [handler, method, url, body] of [
      [fn.member, 'GET', '/api/member?summary=1'], [fn.member, 'GET', '/api/member'], [fn.progress, 'GET', '/api/progress'], [fn.challenge, 'POST', '/api/barcode-challenge', { action: 'enrol' }],
      [fn.questionnaire, 'PUT', '/api/questionnaire', { section: 1, answers: { preferredName: leaver.name, email: leaver.email, adultConfirmed: true } }],
    ]) assert.equal((await call(handler, leaver, method, url, body)).status, 401, `${method} ${url}`);
    assert.deepEqual(await mentions(leaver.sub, leaver.email, leaver.name), before);
  });

  test('a new member still gets a profile, and an Identity outage locks nobody out', async () => {
    for (const outage of [false, true]) {
      const who = person(outage ? 'outage' : 'newcomer');
      accounts.set(who.sub, { id: who.sub, email: who.email, app_metadata: {}, user_metadata: {} });
      failing.identity = outage;
      try {
        assert.equal((await call(fn.member, who, 'GET', '/api/member?summary=1')).status, 200);
      } finally {
        failing.identity = false;
      }
      assert.equal((await mentions(who.sub)).profiles, 1);
    }
  });

  test('another member’s records, picture, login and membership are untouched', async () => {
    assert.ok(accounts.has(stayer.sub));
    assert.equal(await avatars.store.get(avatars.key(stayer.sub)), 'synthetic picture');
    assert.ok(!stripeCalls.some((entry) => entry.includes(stayer.sub.slice(0, 8))));
    const kept = await mentions(stayer.sub);
    for (const table of ['profiles', 'member_welcome_details', 'member_health_information', 'member_form_submissions', 'member_form_drafts', 'member_weekly_scores', 'challenge_participants', 'challenge_testimonials', 'education_entitlements', 'member_messages', 'email_outbox']) assert.ok(kept[table], table);
    const answers = await mentions(secret);
    assert.equal(answers.challenge_responses, 2, 'only the remaining member’s answers exist');
    const { rows } = await db.query('SELECT DISTINCT user_id FROM challenge_responses');
    assert.deepEqual(rows, [{ user_id: stayer.sub }]);
  });
});
