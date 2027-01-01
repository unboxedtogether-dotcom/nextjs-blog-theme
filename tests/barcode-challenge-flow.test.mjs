// Barcode Challenge and Local Food Network tests. They sign in as test
// members and an allowlisted admin and call the real endpoints.
//
// They run against a throwaway local copy of Netlify Database built from the
// project's migrations, so no live member data is read or changed.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { TestDatabase, verifyEmail } from './support/database.mjs';

const origin = 'https://challenge.test';
const memberA = { sub: randomUUID(), email: 'a@challenge.test', name: 'Challenge Member A', roles: ['member'] };
const memberB = { sub: randomUUID(), email: 'b@challenge.test', name: 'Challenge Member B', roles: ['member'] };
const admin = { sub: randomUUID(), email: 'admin@challenge.test', name: 'Challenge Admin', roles: ['member', 'admin'] };
const roleOnly = { sub: randomUUID(), email: 'role@challenge.test', name: 'Role Only', roles: ['admin'] };

function signInAs(member) {
  globalThis.netlifyIdentityContext = member
    ? { user: { sub: member.sub, email: member.email, app_metadata: { roles: member.roles }, user_metadata: { full_name: member.name } } }
    : undefined;
}

async function call(handler, member, method, path, body, { form } = {}) {
  signInAs(member);
  const init = { method, headers: { origin } };
  if (form) init.body = form;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  const response = await handler(new Request(`${origin}${path}`, init));
  const isPdf = (response.headers.get('content-type') || '').includes('pdf');
  const raw = isPdf ? new Uint8Array(await response.arrayBuffer()) : null;
  const text = isPdf ? '' : await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: response.status, body: json, text, raw, headers: response.headers };
}

describe('barcode challenge and local food network', () => {
  let localDb;
  let owner;
  let fn;
  let today;

  before(async () => {
    delete process.env.RESEND_API_KEY;
    localDb = new TestDatabase();
    const url = await localDb.start();
    await localDb.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations', import.meta.url)));
    process.env.NETLIFY_DB_URL = url;
    delete process.env.NETLIFY_DATABASE_URL;
    owner = new pg.Client({ connectionString: url });
    await owner.connect();
    await owner.query('INSERT INTO member_admins (email, added_by) VALUES ($1, $2)', [admin.email, 'test']);
    for (const person of [admin, memberA, memberB]) await verifyEmail(owner, person);
    [{ today }] = (await owner.query("SELECT to_char(timezone('Europe/London', NOW()), 'YYYY-MM-DD') AS today")).rows;
    const load = async (name) => (await import(`../netlify/functions/${name}.mjs`)).default;
    fn = {
      challenge: await load('barcode-challenge'),
      guide: await load('barcode-guide'),
      stories: await load('barcode-challenge-stories'),
      adminChallenge: await load('admin-barcode-challenge'),
      network: await load('food-network'),
      adminNetwork: await load('admin-food-network'),
    };
  });

  after(async () => {
    signInAs(null);
    await owner?.end().catch(() => {});
    await localDb?.stop();
  });

  test('signed-out visitors cannot see challenge records, the guide or admin data', async () => {
    for (const [handler, path] of [
      [fn.challenge, '/api/barcode-challenge'], [fn.guide, '/api/barcode-challenge/guide'],
      [fn.guide, '/api/barcode-challenge/certificate'], [fn.adminChallenge, '/api/admin/barcode-challenge'],
      [fn.adminNetwork, '/api/admin/food-network'],
    ]) {
      assert.equal((await call(handler, null, 'GET', path)).status, 401, path);
    }
    const nominate = await call(fn.network, null, 'POST', '/api/food-network/recommend', { businessName: 'X' });
    assert.equal(nominate.status, 401);
  });

  test('a member must join before downloading the guide', async () => {
    const before = await call(fn.challenge, memberA, 'GET', '/api/barcode-challenge');
    assert.equal(before.status, 200);
    assert.equal(before.body.enrolled, false);
    assert.equal((await call(fn.guide, memberA, 'GET', '/api/barcode-challenge/guide')).status, 403);
  });

  test('joining is explicit and never creates a duplicate', async () => {
    const first = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'enrol', source: 'test' });
    assert.equal(first.status, 200, first.text);
    assert.equal(first.body.state.participant.status, 'registered');
    assert.equal(first.body.milestone, 'registered');
    const again = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'enrol', source: 'test' });
    assert.equal(again.status, 200);
    assert.equal(again.body.milestone, undefined);
    const [{ total }] = (await owner.query('SELECT COUNT(*)::int AS total FROM challenge_participants WHERE user_id = $1', [memberA.sub])).rows;
    assert.equal(total, 1);
    const events = (await owner.query("SELECT event_type FROM challenge_events WHERE user_id = $1 AND event_type = 'enrolled'", [memberA.sub])).rows;
    assert.equal(events.length, 1, 'one enrolment event');
  });

  test('the guide is a two-page PDF, and downloads are logged separately', async () => {
    const download = await call(fn.guide, memberA, 'GET', '/api/barcode-challenge/guide');
    assert.equal(download.status, 200);
    assert.equal(new TextDecoder().decode(download.raw.slice(0, 5)), '%PDF-');
    assert.match(download.headers.get('content-disposition'), /attachment/);
    assert.match(download.headers.get('cache-control'), /no-store|private/);
    const view = await call(fn.guide, memberA, 'GET', '/api/barcode-challenge/guide?disposition=inline');
    assert.match(view.headers.get('content-disposition'), /inline/);
    const rows = (await owner.query('SELECT event_type FROM challenge_events WHERE user_id = $1 ORDER BY created_at', [memberA.sub])).rows.map((r) => r.event_type);
    assert.ok(rows.includes('guide_downloaded') && rows.includes('guide_viewed'));
    const [participant] = (await owner.query('SELECT first_guide_download_at FROM challenge_participants WHERE user_id = $1', [memberA.sub])).rows;
    assert.ok(participant.first_guide_download_at);
  });

  test('start dates move a member to scheduled or active', async () => {
    const future = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * 86400000).toISOString().slice(0, 10);
    const scheduled = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'start_date', startDate: future });
    assert.equal(scheduled.body.state.summary.status, 'scheduled');
    const active = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'start_date', startDate: today });
    assert.equal(active.body.state.summary.status, 'active');
    assert.equal(active.body.state.summary.day, 1);
    const tooFar = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'start_date', startDate: '2099-01-01' });
    assert.equal(tooFar.status, 422);
    const early = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'complete' });
    assert.equal(early.status, 409, 'cannot finish before Day 30');
  });

  test("members cannot see or change each other's challenge records", async () => {
    const otherView = await call(fn.challenge, memberB, 'GET', `/api/barcode-challenge?user_id=${memberA.sub}`);
    assert.equal(otherView.body.enrolled, false);
    assert.ok(!otherView.text.includes(memberA.sub));
    signInAs(memberB);
    assert.equal((await call(fn.guide, memberB, 'GET', '/api/barcode-challenge/guide')).status, 403);
  });

  test('the final assessment needs consent, testimonials need approval', async () => {
    const noConsent = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'final_assessment', answers: {} });
    assert.equal(noConsent.status, 422);
    const story = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', {
      action: 'testimonial', body: 'Reading labels changed how I shop.', displayName: 'A', publishConsent: true,
    });
    assert.equal(story.status, 200, story.text);
    assert.deepEqual((await call(fn.stories, null, 'GET', '/api/barcode-challenge/stories')).body.stories, []);
    const list = await call(fn.adminChallenge, admin, 'GET', '/api/admin/barcode-challenge?view=testimonials');
    assert.equal(list.status, 200, list.text);
    const [entry] = list.body.testimonials;
    const approved = await call(fn.adminChallenge, admin, 'POST', '/api/admin/barcode-challenge', { action: 'testimonial_status', id: entry.id, status: 'approved' });
    assert.equal(approved.status, 200, approved.text);
    const published = await call(fn.stories, null, 'GET', '/api/barcode-challenge/stories');
    assert.equal(published.body.stories.length, 1);
    assert.ok(!published.text.includes(memberA.email) && !published.text.includes(memberA.sub));
  });

  test('admin statistics are aggregated and small groups are hidden', async () => {
    assert.equal((await call(fn.adminChallenge, roleOnly, 'GET', '/api/admin/barcode-challenge')).status, 403);
    assert.equal((await call(fn.adminChallenge, memberB, 'GET', '/api/admin/barcode-challenge')).status, 403);
    const stats = await call(fn.adminChallenge, admin, 'GET', '/api/admin/barcode-challenge');
    assert.equal(stats.status, 200, stats.text);
    assert.ok(!stats.text.includes(memberA.email) && !stats.text.includes(memberA.name));
    const csv = await call(fn.adminChallenge, admin, 'GET', '/api/admin/barcode-challenge?export=csv');
    assert.equal(csv.status, 200);
    assert.ok(!csv.text.includes(memberA.email));
  });

  test('withdrawing keeps the record and rejoining reuses it', async () => {
    const unconfirmed = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'withdraw' });
    assert.equal(unconfirmed.status, 422);
    const out = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'withdraw', confirm: true });
    assert.equal(out.body.state.participant.status, 'withdrawn');
    const back = await call(fn.challenge, memberA, 'POST', '/api/barcode-challenge', { action: 'enrol' });
    assert.notEqual(back.body.state.participant.status, 'withdrawn');
    const [{ total }] = (await owner.query('SELECT COUNT(*)::int AS total FROM challenge_participants WHERE user_id = $1', [memberA.sub])).rows;
    assert.equal(total, 1);
  });

  test('supplier applications stay private until an admin publishes a listing', async () => {
    const form = new FormData();
    form.set('businessName', 'Test Valley Farm');
    form.set('contactName', 'Private Contact Person');
    form.set('contactEmail', 'private-contact@supplier.test');
    form.set('address', '1 Test Lane');
    form.append('categories', 'farm');
    form.set('publishPermission', 'yes');
    form.set('started_at', String(Date.now() - 60000));
    const applied = await call(fn.network, null, 'POST', '/api/food-network/apply', undefined, { form });
    assert.equal(applied.status, 201, applied.text);

    const empty = await call(fn.network, null, 'GET', '/api/food-network/search?lat=53.48&lng=-2.24&radius=25');
    assert.equal(empty.status, 200, empty.text);
    assert.equal(empty.body.suppliers.length, 0, 'applications are never listed');

    assert.equal((await call(fn.adminNetwork, roleOnly, 'GET', '/api/admin/food-network')).status, 403);
    const lists = await call(fn.adminNetwork, admin, 'GET', '/api/admin/food-network');
    assert.equal(lists.status, 200, lists.text);
    const application = lists.body.applications.find((row) => row.business_name === 'Test Valley Farm');
    assert.ok(application);

    const saved = await call(fn.adminNetwork, admin, 'POST', '/api/admin/food-network', {
      action: 'save_supplier', applicationId: application.id,
      supplier: { businessName: 'Test Valley Farm', categories: ['farm'], town: 'Testtown', latitude: 53.5, longitude: -2.25, email: 'shop@supplier.test' },
    });
    assert.equal(saved.status, 200, saved.text);
    assert.equal((await call(fn.network, null, 'GET', '/api/food-network/search?lat=53.48&lng=-2.24')).body.suppliers.length, 0, 'drafts are hidden');

    const published = await call(fn.adminNetwork, admin, 'POST', '/api/admin/food-network', { action: 'supplier_status', id: saved.body.id, status: 'published' });
    assert.equal(published.status, 200, published.text);
    const near = await call(fn.network, null, 'GET', '/api/food-network/search?lat=53.48&lng=-2.24&radius=5');
    assert.equal(near.body.suppliers.length, 1);
    assert.ok(near.body.suppliers[0].distance < 5);
    assert.ok(!near.text.includes('private-contact@supplier.test') && !near.text.includes('Private Contact Person'));
    const far = await call(fn.network, null, 'GET', '/api/food-network/search?lat=50.37&lng=-4.14&radius=100');
    assert.equal(far.body.suppliers.length, 0, 'outside the radius');
    const wrongCategory = await call(fn.network, null, 'GET', '/api/food-network/search?category=butcher');
    assert.equal(wrongCategory.body.suppliers.length, 0);

    const archived = await call(fn.adminNetwork, admin, 'POST', '/api/admin/food-network', { action: 'supplier_status', id: saved.body.id, status: 'archived' });
    assert.equal(archived.status, 200);
    assert.equal((await call(fn.network, null, 'GET', '/api/food-network/search')).body.suppliers.length, 0);
  });

  test('members can recommend a supplier; the database is closed to the member role', async () => {
    const nominated = await call(fn.network, memberB, 'POST', '/api/food-network/recommend', {
      businessName: 'Corner Butcher', location: 'Testtown', reason: 'Great local meat', categories: ['butcher'],
    });
    assert.equal(nominated.status, 201, nominated.text);
    await assert.rejects(owner.query(`
      BEGIN; SET LOCAL ROLE unboxed_member_access; SELECT * FROM supplier_applications;
    `).finally(() => owner.query('ROLLBACK')), /permission denied/);
  });
});
