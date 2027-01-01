// Who may open what. Signs in as every kind of visitor and calls the real
// endpoints against a throwaway local database, so no live account, email or
// payment is involved. It also checks that restricted content cannot be found
// in anything the website makes public.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { TestDatabase, verifyEmail } from './support/database.mjs';
import { loadSection, sectionKeys } from '../netlify/functions/_shared/challenge-content/sections.mjs';
import { finalAssessment, finalAssessmentText } from '../netlify/functions/_shared/challenge-content/assessment.mjs';
import { faqs, participantSections } from '../utils/barcode-challenge/public-content.mjs';
import { challengeCta } from '../utils/barcode-challenge/cta.mjs';
import { isChallengeReturn } from '../utils/barcode-challenge/intent.js';
import { addDays, milestones, ukToday } from '../utils/barcode-challenge/schedule.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const origin = 'https://access.test';
const person = (name, roles = ['member']) => ({ sub: randomUUID(), email: `${name}@access.test`, name: `Access ${name}`, roles });
const people = {
  unverified: person('unverified'), member: person('member'), registered: person('registered'), scheduled: person('scheduled'), active: person('active'),
  completed: person('completed'), withdrawn: person('withdrawn'), subscriber: person('subscriber'), purchaser: person('purchaser'),
  moderator: person('moderator'), roleOnly: person('roleonly', ['admin']), admin: person('admin', ['member', 'admin']), owner: person('owner', ['member', 'admin']),
};
const taking = ['registered', 'scheduled', 'active', 'completed'];
const today = ukToday();

async function call(handler, who, path, { method = 'GET', body } = {}) {
  globalThis.netlifyIdentityContext = who ? { user: { sub: who.sub, email: who.email, app_metadata: { roles: who.roles }, user_metadata: { full_name: who.name } } } : undefined;
  const response = await handler(new Request(`${origin}${path}`, { method, headers: { origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), {});
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a PDF */ }
  return { status: response.status, body: json, text, headers: response.headers };
}

describe('access control', () => {
  let localDb;
  let db;
  let fn;
  let store;
  const content = (who, section = 'start') => call(fn.content, who, `/api/barcode-challenge/content?section=${section}`);
  const post = (who, action, extra = {}) => call(fn.challenge, who, '/api/barcode-challenge', { method: 'POST', body: { action, ...extra } });
  const participants = async (who) => (await db.query('SELECT status, start_date::text, completed_at FROM challenge_participants WHERE user_id = $1', [who.sub])).rows;

  before(async () => {
    delete process.env.RESEND_API_KEY;
    localDb = new TestDatabase();
    const url = await localDb.start();
    await localDb.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations', import.meta.url)));
    process.env.NETLIFY_DB_URL = url;
    delete process.env.NETLIFY_DATABASE_URL;
    db = new pg.Client({ connectionString: url });
    await db.connect();
    const load = async (name) => (await import(`../netlify/functions/${name}.mjs`)).default;
    fn = {
      content: await load('barcode-content'), challenge: await load('barcode-challenge'), guide: await load('barcode-guide'), education: await load('education'),
      member: await load('member-data'), record: await load('food-record'), search: await load('member-additive-search'), exportData: await load('member-export'),
      adminChallenge: await load('admin-barcode-challenge'), adminMembers: await load('admin-members'),
    };
    store = await import('../netlify/functions/_shared/education.mjs');

    for (const [key, who] of Object.entries(people)) {
      await verifyEmail(db, who);
      if (key === 'unverified') await db.query('UPDATE profiles SET email_verified_at = NULL WHERE id = $1', [who.sub]);
    }
    await db.query('UPDATE profiles SET is_moderator = TRUE WHERE id = $1', [people.moderator.sub]);
    await db.query("INSERT INTO member_admins (email, user_id, added_by, role) VALUES ($1, $2, 'test', 'admin'), ($3, $4, 'test', 'owner')", [people.admin.email, people.admin.sub, people.owner.email, people.owner.sub]);
    for (const [key, status, start] of [['registered', 'registered', null], ['scheduled', 'scheduled', addDays(today, 5)], ['active', 'active', addDays(today, -3)], ['completed', 'completed', addDays(today, -40)], ['withdrawn', 'withdrawn', addDays(today, -3)]]) {
      await db.query(`INSERT INTO challenge_participants (user_id, challenge_id, status, start_date, expected_completion_date, completed_at, withdrawn_at)
        VALUES ($1, 'barcode-30', $2, $3::date, $3::date + 29, CASE WHEN $2 = 'completed' THEN NOW() END, CASE WHEN $2 = 'withdrawn' THEN NOW() END)`, [people[key].sub, status, start]);
    }
  });
  after(async () => {
    globalThis.netlifyIdentityContext = undefined;
    await db?.end().catch(() => {});
    await localDb?.stop();
  });

  test('every challenge section opens for participants in each state, before and after the start', async () => {
    assert.deepEqual(sectionKeys, participantSections.map((item) => item.key));
    for (const key of taking) {
      for (const section of sectionKeys) {
        const result = await content(people[key], section);
        assert.equal(result.status, 200, `${key} ${section}`);
        assert.equal(result.body.section, section);
        assert.equal(result.body.preview, false);
      }
    }
    assert.equal((await content(people.active, 'nope')).status, 404);
    assert.equal((await content(people.active, '__proto__')).status, 404);
  });

  test('everyone else is refused, told why, and sent none of the content', async () => {
    for (const [who, status, need] of [
      [null, 401, 'sign_in'], [people.unverified, 403, 'verify_email'], [people.member, 403, 'join'], [people.subscriber, 403, 'join'], [people.purchaser, 403, 'join'],
      [people.moderator, 403, 'join'], [people.roleOnly, 403, 'join'], [people.withdrawn, 403, 'rejoin'],
    ]) {
      for (const section of sectionKeys) {
        const result = await content(who, section);
        assert.equal(result.status, status, `${need} ${section}`);
        assert.deepEqual(Object.keys(result.body).sort(), ['error', 'need']);
        assert.equal(result.body.need, need);
      }
    }
  });

  test('an unverified account is refused even if a participant record exists', async () => {
    await db.query("INSERT INTO challenge_participants (user_id, challenge_id) VALUES ($1, 'barcode-30')", [people.unverified.sub]);
    assert.equal((await content(people.unverified)).body.need, 'verify_email');
    assert.equal((await call(fn.guide, people.unverified, '/api/barcode-challenge/guide')).status, 403);
    assert.equal((await call(fn.education, people.unverified, `/api/education/claim/${store.FREE_GUIDE}`, { method: 'POST', body: {} })).status, 403);
    await db.query('DELETE FROM challenge_participants WHERE user_id = $1', [people.unverified.sub]);
    assert.equal((await post(people.unverified, 'enrol')).status, 403);
    assert.deepEqual(await participants(people.unverified), []);
  });

  test('admins and owners can preview without becoming participants', async () => {
    for (const who of [people.admin, people.owner]) {
      const result = await content(who, 'meals');
      assert.equal(result.status, 200);
      assert.equal(result.body.preview, true);
      assert.deepEqual(await participants(who), []);
    }
    for (const who of [people.member, people.moderator, people.roleOnly]) assert.equal((await call(fn.adminChallenge, who, '/api/admin/barcode-challenge')).status, 403);
  });

  test('private replies are never stored in a shared cache', async () => {
    const replies = [
      await content(people.active), await content(null), await content(people.member), await call(fn.challenge, people.active, '/api/barcode-challenge'),
      await call(fn.guide, people.active, '/api/barcode-challenge/guide'), await call(fn.guide, null, '/api/barcode-challenge/guide'),
      await call(fn.record, people.member, '/api/food/record?type=additive&slug=e102-tartrazine'), await call(fn.record, null, '/api/food/record?type=additive&slug=e102-tartrazine'),
      await call(fn.education, people.active, '/api/education/library'),
    ];
    for (const { headers } of replies) {
      assert.match(headers.get('cache-control'), /private, no-store/);
      assert.match(headers.get('vary') || '', /cookie/i);
      assert.equal(headers.get('netlify-cdn-cache-control'), null);
      assert.equal(headers.get('cdn-cache-control'), null);
    }
  });

  test('the free guide follows participation through every route', async () => {
    const guide = (who) => call(fn.guide, who, '/api/barcode-challenge/guide');
    const claim = (who) => call(fn.education, who, `/api/education/claim/${store.FREE_GUIDE}`, { method: 'POST', body: {} });
    const reader = (who, action = 'reader') => call(fn.education, who, `/api/education/publication/${store.FREE_GUIDE}/${action}${action === 'page' ? '?page=1' : ''}`);
    const library = async (who) => (await call(fn.education, who, '/api/education/library')).body.items.map((item) => item.slug);

    for (const key of taking) assert.equal((await guide(people[key])).status, 200, key);
    for (const key of ['member', 'withdrawn', 'moderator', 'subscriber', 'purchaser', 'admin']) {
      assert.equal((await guide(people[key])).status, 403, key);
      assert.equal((await claim(people[key])).status, 409, key);
      assert.equal((await reader(people[key])).status, 403, key);
    }
    assert.equal((await guide(null)).status, 401);

    // A guide saved earlier closes on every route while withdrawn, then returns.
    const who = people.scheduled;
    assert.ok((await library(who)).includes(store.FREE_GUIDE));
    await post(who, 'withdraw', { confirm: true });
    assert.deepEqual(await library(who), []);
    for (const action of ['reader', 'page', 'download']) assert.equal((await reader(who, action)).status, 403, action);
    assert.equal((await guide(who)).status, 403);
    assert.equal((await claim(who)).status, 409);
    await post(who, 'enrol');
    assert.ok((await library(who)).includes(store.FREE_GUIDE));
    assert.equal((await reader(who)).status, 200);

    // Access the team granted by hand does not depend on the challenge.
    const [version] = await store.query('SELECT id FROM education_versions WHERE product = $1', [store.FREE_GUIDE]);
    await store.transaction((run) => store.grant(run, { userId: people.withdrawn.sub, product: store.FREE_GUIDE, source: 'complimentary', sourceRef: 'test', version: version.id, updates: true }));
    assert.equal((await reader(people.withdrawn)).status, 200);
    await store.query("DELETE FROM education_entitlements WHERE user_id = $1", [people.withdrawn.sub]);
  });

  test('paid publications follow purchases and subscriptions, never the challenge', async () => {
    const access = async (who, product) => (await store.query(`${store.eligible} SELECT DISTINCT product, source FROM eligible_versions`, [who.sub])).filter((row) => row.product === product).map((row) => row.source);
    const food = 'food-intelligence-beyond-the-label';
    await db.query(`INSERT INTO education_versions (product, edition, asset_key, page_count, published_at, uploaded_by)
      SELECT slug, 'access-test', 'missing', 2, NOW(), 'test' FROM education_products WHERE slug = ANY($1)`, [[store.PAID_GUIDE, food]]);
    await db.query("UPDATE education_products SET status = 'published' WHERE slug = ANY($1)", [[store.PAID_GUIDE, food]]);
    const versions = Object.fromEntries((await store.query("SELECT product, id FROM education_versions WHERE edition = 'access-test'")).map((row) => [row.product, row.id]));
    for (const product of [store.PAID_GUIDE, food]) await store.transaction((run) => store.grant(run, { userId: people.purchaser.sub, product, source: 'purchase', sourceRef: `order-${product}`, version: versions[product] }));
    const plan = (await db.query("SELECT id FROM membership_plan_prices WHERE plan = 'tier-1' LIMIT 1")).rows[0];
    await db.query("INSERT INTO membership_subscriptions (user_id, plan, price_id, livemode, status, started_at) VALUES ($1, 'tier-1', $2, false, 'active', NOW())", [people.subscriber.sub, plan.id]);

    assert.deepEqual(await access(people.purchaser, store.PAID_GUIDE), ['purchase']);
    assert.deepEqual(await access(people.purchaser, food), ['purchase']);
    assert.deepEqual(await access(people.subscriber, store.PAID_GUIDE), ['membership']);
    assert.deepEqual(await access(people.subscriber, food), [], 'Food Intelligence is never included in membership');
    for (const key of [...taking, 'member']) for (const product of [store.PAID_GUIDE, food]) {
      assert.deepEqual(await access(people[key], product), [], `${key} ${product}`);
      assert.equal((await call(fn.education, people[key], `/api/education/publication/${product}/reader`)).status, 403);
    }
    // Joining and leaving the challenge changes nothing that was paid for.
    await post(people.purchaser, 'enrol');
    await post(people.purchaser, 'withdraw', { confirm: true });
    assert.deepEqual(await access(people.purchaser, store.PAID_GUIDE), ['purchase']);
    assert.deepEqual(await access(people.purchaser, food), ['purchase']);
    await db.query('DELETE FROM challenge_participants WHERE user_id = $1', [people.purchaser.sub]);
  });

  test('joining is one explicit step: nothing enrols a member by looking', async () => {
    for (const [handler, path] of [[fn.content, '/api/barcode-challenge/content?section=start'], [fn.challenge, '/api/barcode-challenge'], [fn.guide, '/api/barcode-challenge/guide'], [fn.member, '/api/member?summary=1']]) await call(handler, people.member, path);
    assert.deepEqual(await participants(people.member), []);
    const joined = await post(people.member, 'enrol');
    assert.equal(joined.status, 200);
    await post(people.member, 'enrol');
    assert.equal((await participants(people.member)).length, 1);
    assert.equal((await content(people.member)).status, 200, 'open at once, before any start date');
    const { rows: [profile] } = await db.query('SELECT marketing_consent, membership_tier FROM profiles WHERE id = $1', [people.member.sub]);
    assert.equal(profile.marketing_consent, false);
    const { rows: consents } = await db.query('SELECT 1 FROM member_consent_events WHERE user_id = $1', [people.member.sub]);
    assert.equal(consents.length, 0, 'joining records no health or marketing consent');
  });

  test('withdrawn members keep control of their own answers; rejoining restores the record', async () => {
    const who = people.withdrawn;
    const before = await participants(who);
    const state = (await call(fn.challenge, who, '/api/barcode-challenge')).body;
    assert.equal(state.participant.status, 'withdrawn');
    assert.equal(state.assessment, null, 'no challenge questions while withdrawn');
    assert.equal((await call(fn.exportData, who, '/api/forms/export?format=json')).status, 200);
    assert.equal((await post(who, 'delete_answers', { scope: 'all', confirm: true })).status, 200);
    assert.equal((await content(who)).body.need, 'rejoin');
    await post(who, 'enrol');
    const [record, ...extra] = await participants(who);
    assert.equal(extra.length, 0);
    assert.equal(record.start_date, before[0].start_date);
    assert.equal((await content(who)).status, 200);

    // Someone who finished, left and came back is still someone who finished.
    await post(people.completed, 'withdraw', { confirm: true });
    assert.equal((await call(fn.guide, people.completed, '/api/barcode-challenge/certificate')).status, 403);
    const back = await post(people.completed, 'enrol');
    assert.equal(back.body.state.participant.status, 'completed');
    assert.equal((await call(fn.guide, people.completed, '/api/barcode-challenge/certificate')).status, 200);
  });

  test('assessment questions are only sent to participants', async () => {
    assert.ok((await call(fn.challenge, people.active, '/api/barcode-challenge')).body.assessment.questions.length);
    const outsider = await call(fn.challenge, people.moderator, '/api/barcode-challenge');
    assert.ok(!outsider.text.includes(finalAssessment[0].label));
  });

  test('the site header knows each status, and the team sees them separately', async () => {
    const summary = async (who) => (await call(fn.member, who, '/api/member?summary=1')).body.challenge?.status || null;
    assert.equal(await summary(people.moderator), null);
    assert.equal(await summary(people.active), 'active');
    assert.equal(await summary(people.completed), 'completed');
    await post(people.registered, 'withdraw', { confirm: true });
    assert.equal(await summary(people.registered), 'withdrawn');
    const { body } = await call(fn.adminMembers, people.owner, '/api/admin/members');
    const listed = Object.fromEntries(body.members.map((item) => [item.id, item.challenge?.status || null]));
    assert.equal(listed[people.moderator.sub], 'none');
    assert.equal(listed[people.scheduled.sub], 'scheduled');
    assert.equal(listed[people.active.sub], 'active');
    assert.equal(listed[people.completed.sub], 'completed');
    assert.equal(listed[people.registered.sub], 'withdrawn');
    assert.equal(listed[people.admin.sub], 'none', 'previewing is not taking part');
  });

  test('food records: basics and safety for everyone, full detail for verified members', async () => {
    const path = '/api/food/record?type=additive&slug=e102-tartrazine';
    for (const [who, need] of [[null, 'sign_in'], [people.unverified, 'verify_email']]) {
      const { body } = await call(fn.record, who, path);
      assert.equal(body.need, need);
      assert.equal(body.record, undefined);
      assert.ok(body.preview.safety.length);
      assert.equal((await call(fn.search, who, '/api/member-additives?q=e102')).status, need === 'sign_in' ? 401 : 403);
    }
    assert.ok((await call(fn.record, people.moderator, path)).body.record.evidence_suggests);
  });
});

// Every sentence of challenge content, as the server would send it.
function sentences(value, found = new Set()) {
  if (typeof value === 'string') { if (value.length >= 40) found.add(value); } else if (value && typeof value === 'object') Object.values(value).forEach((item) => sentences(item, found));
  return found;
}
const filesIn = (dir) => readdirSync(`${root}${dir}`, { recursive: true, withFileTypes: true }).filter((item) => item.isFile()).map((item) => `${item.parentPath}/${item.name}`);

test('restricted content is not in any page, component, shared script or public file', () => {
  const publicSource = ['pages', 'components', 'utils', 'public'].flatMap(filesIn).filter((file) => /\.(?:m?js|json|txt|html|xml|css|svg|webmanifest)$/.test(file)).map((file) => [file, readFileSync(file, 'utf8')]);
  const shared = new Set([...sentences(milestones), ...faqs.map((item) => item.a)]);
  const restricted = [...sentences(sectionKeys.map((key) => loadSection(key).content)), ...finalAssessment.map((item) => item.label), ...finalAssessmentText.map((item) => item.label)].filter((text) => !shared.has(text));
  assert.ok(restricted.length > 300, `only ${restricted.length} sentences were checked`);
  for (const [file, source] of publicSource) {
    assert.doesNotMatch(source, /from '[^']*netlify\/(?:functions|private)/, `${file} imports server files`);
    for (const text of restricted) assert.ok(!source.includes(text), `${file} contains: ${text}`);
  }
});

test('the readable guide pages are no longer public images', () => {
  for (const name of ['guide-front-preview.jpg', 'guide-back-preview.jpg']) assert.equal(existsSync(`${root}public/images/barcode-challenge/${name}`), false, name);
  assert.deepEqual(filesIn('public').filter((file) => /\.pdf$|barcode-guide/i.test(file)), []);
});

test('each visitor gets one clear button', () => {
  assert.match(challengeCta().href, /^\/signup\?next=/);
  const label = (status) => challengeCta({ signedIn: true, status }).label;
  assert.equal(challengeCta().label, 'Join the Challenge — FREE');
  assert.equal(label(null), 'Join the Challenge');
  assert.equal(label('registered'), 'Open My Challenge');
  assert.equal(label('scheduled'), 'Open My Challenge');
  assert.equal(label('active'), 'Continue My Challenge');
  assert.equal(label('completed'), 'View My Challenge Results');
  assert.equal(label('withdrawn'), 'Rejoin the Challenge');
  for (const path of ['/barcode-challenge', '/barcode-challenge?join=1', '/members/barcode-challenge/meals']) assert.ok(isChallengeReturn(path), path);
  for (const path of ['', '/', '/barcode-challenges', '/education/barcode-challenge', 'https://evil.test/barcode-challenge']) assert.ok(!isChallengeReturn(path), path);
});
