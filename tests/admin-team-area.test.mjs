// Team area regression tests: permission checks, dashboard figures and
// attention items, shared status wording, pagination totals, pounds-to-pence
// conversion and admin access protections.
//
// They run against a throwaway local copy of Netlify Database built from the
// project's migrations, so no live member data is read or changed, and no
// email is sent (email delivery is switched off for the run).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { TestDatabase, verifyEmail } from './support/database.mjs';
import { toMinorUnits, toPounds, formatMoney } from '../utils/money.mjs';
import { periodRange } from '../utils/admin-reporting.mjs';
import { emailStatuses, emailStatusLabels, emailStatusGroups, emailStatusSummary, optionalProgress, referralMilestoneCounts } from '../utils/member-status.mjs';

const origin = 'https://team.test';
const owner = { sub: randomUUID(), email: 'owner@team.test', name: 'Team Owner', roles: ['member', 'admin'] };
const roleOnly = { sub: randomUUID(), email: 'roleonly@team.test', name: 'Role Only', roles: ['member', 'admin'] };
const moderator = { sub: randomUUID(), email: 'moderator@team.test', name: 'Moderator', roles: ['member'] };
const members = Array.from({ length: 7 }, (_, index) => ({ sub: randomUUID(), email: `member${index}@team.test`, name: `Member ${index}`, roles: ['member'] }));

function signInAs(member) {
  globalThis.netlifyIdentityContext = member
    ? { user: { sub: member.sub, email: member.email, app_metadata: { roles: member.roles }, user_metadata: { full_name: member.name } } }
    : undefined;
}

async function call(handler, member, method, path, body, context) {
  signInAs(member);
  const init = { method, headers: { origin, 'content-type': 'application/json' } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const response = await handler(new Request(`${origin}${path}`, init), context);
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: response.status, body: json, text };
}

describe('shared helpers', () => {
  test('prices typed in pounds are stored in pence', () => {
    assert.equal(toMinorUnits('4.99'), 499);
    assert.equal(toMinorUnits('£4.99'), 499);
    assert.equal(toMinorUnits('4'), 400);
    assert.equal(toMinorUnits('4.5'), 450);
    assert.equal(toMinorUnits('9.99'), 999);
    assert.ok(Number.isNaN(toMinorUnits('499p')));
    assert.ok(Number.isNaN(toMinorUnits('4.999')));
    assert.ok(Number.isNaN(toMinorUnits('')));
    assert.equal(toPounds(499), '4.99');
    assert.equal(formatMoney(499, 'gbp'), '£4.99');
  });

  test('reporting periods use UK days, including across British Summer Time', () => {
    const summer = periodRange('today', {}, new Date('2026-07-01T23:30:00Z'));
    assert.equal(summer.startDate, '2026-07-02', 'half past midnight in London is already the next day');
    assert.equal(new Date(summer.start).toISOString(), '2026-07-01T23:00:00.000Z');
    const week = periodRange('7d', {}, new Date('2026-12-19T12:00:00Z'));
    assert.equal(week.days, 7);
    assert.equal(week.startDate, '2026-12-13');
    assert.ok(periodRange('custom', { from: '2026-02-10', to: '2026-01-01' }).error, 'an end date before the start is refused');
    assert.equal(periodRange('custom', { from: '2026-01-01', to: '2026-01-31' }).days, 31);
  });

  test('email statuses use one set of labels and never call an accepted email delivered', () => {
    assert.equal(emailStatuses.length, 10);
    assert.equal(emailStatusLabels.sent, 'Accepted by provider');
    assert.match(emailStatusLabels.delivered, /confirmed/i);
    assert.deepEqual(emailStatusGroups.accepted, ['sent']);
    assert.ok(!emailStatusGroups.accepted.includes('delivered'));
    const summary = emailStatusSummary([{ status: 'sent', n: 3 }, { status: 'delivered', n: 2 }, { status: 'bounced', n: 1 }, { status: 'complained', n: 1 }, { status: 'queued', n: 4 }]);
    assert.equal(summary.accepted, 3);
    assert.equal(summary.delivered, 2);
    assert.equal(summary.problems, 2);
    assert.equal(summary.pending, 4);
    assert.equal(summary.total, 11);
  });

  test('optional sections are none, partial or all — never overdue', () => {
    assert.equal(optionalProgress(0), 'none');
    assert.equal(optionalProgress(1), 'partial');
    assert.equal(optionalProgress(2), 'partial');
    assert.equal(optionalProgress(3), 'all');
  });

  test('referral milestones stay counted after a referral moves on', () => {
    const counts = referralMilestoneCounts([
      { shared_at: '2026-01-01', email_status: 'delivered', first_opened_at: '2026-01-02', prospect_at: '2026-01-03', registered_user_id: 'someone', registered_onboarded: true },
      { sent_at: '2026-01-01', email_status: 'sent' },
    ]);
    assert.equal(counts.created, 2);
    assert.equal(counts.opened, 1, 'a registered referral still counts as opened');
    assert.equal(counts.registered, 1);
  });
});

describe('team area endpoints', () => {
  let localDb;
  let db;
  const fn = {};

  before(async () => {
    delete process.env.RESEND_API_KEY;
    process.env.RESEND_WEBHOOK_SECRET = 'whsec_team_area_test_value_never_shown';
    localDb = new TestDatabase();
    const url = await localDb.start();
    await localDb.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations', import.meta.url)));
    process.env.NETLIFY_DB_URL = url;
    delete process.env.NETLIFY_DATABASE_URL;
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query("INSERT INTO member_admins (email, added_by, role) VALUES ($1, 'test', 'owner')", [owner.email]);
    await verifyEmail(db, owner);
    for (const person of [owner, roleOnly, moderator, ...members]) {
      await db.query('INSERT INTO profiles (id, display_name, account_email) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING', [person.sub, person.name, person.email]);
    }
    await db.query('UPDATE profiles SET is_moderator = true WHERE id = $1', [moderator.sub]);
    // Two members joined long ago; the rest this week.
    await db.query("UPDATE profiles SET created_at = now() - interval '60 days' WHERE id = ANY($1::text[])", [[members[0].sub, members[1].sub]]);
    const load = async (name) => (await import(`../netlify/functions/${name}.mjs`)).default;
    for (const name of ['admin-session', 'admin-dashboard', 'admin-system-status', 'admin-members', 'admin-access', 'admin-messages', 'admin-education', 'admin-barcode-challenge', 'admin-reviews']) fn[name] = await load(name);
  });

  after(async () => {
    delete globalThis.netlifyIdentityContext;
    delete process.env.RESEND_WEBHOOK_SECRET;
    await db?.end();
    await localDb?.stop();
  });

  test('the session check admits only allowlisted admins', async () => {
    assert.equal((await call(fn['admin-session'], null, 'GET', '/api/admin/session')).status, 401);
    assert.equal((await call(fn['admin-session'], members[0], 'GET', '/api/admin/session')).status, 403);
    assert.equal((await call(fn['admin-session'], moderator, 'GET', '/api/admin/session')).status, 403, 'moderators get no team access');
    assert.equal((await call(fn['admin-session'], roleOnly, 'GET', '/api/admin/session')).status, 403, 'the Identity role alone is not enough');
    const ok = await call(fn['admin-session'], owner, 'GET', '/api/admin/session');
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.role, 'owner');
  });

  test('every team endpoint refuses members and moderators', async () => {
    const paths = [['admin-dashboard', '/api/admin/dashboard'], ['admin-system-status', '/api/admin/system-status'], ['admin-members', '/api/admin/members'], ['admin-messages', '/api/admin/messages'], ['admin-barcode-challenge', '/api/admin/barcode-challenge'], ['admin-reviews', '/api/admin/reviews']];
    for (const [name, path] of paths) {
      for (const person of [members[0], moderator, roleOnly]) {
        const result = await call(fn[name], person, 'GET', path);
        assert.equal(result.status, 403, `${person.name} → ${path}`);
      }
      assert.equal((await call(fn[name], null, 'GET', path)).status, 401, `signed out → ${path}`);
    }
  });

  test('dashboard figures match the records and attention items only list real work', async () => {
    const result = await call(fn['admin-dashboard'], owner, 'GET', '/api/admin/dashboard?period=7d');
    assert.equal(result.status, 200, result.text);
    const { primary, attention, range, periodSummary } = result.body;
    const [{ n: total }] = (await db.query('SELECT COUNT(*)::int AS n FROM profiles')).rows;
    assert.equal(primary.members, total);
    const [{ n: recent }] = (await db.query("SELECT COUNT(*)::int AS n FROM profiles WHERE created_at >= now() - interval '7 days'")).rows;
    assert.equal(primary.newLast7Days, recent);
    assert.equal(range.period, '7d');
    assert.equal(typeof periodSummary.newMembers, 'number');
    assert.ok(Array.isArray(attention));
    for (const item of attention) {
      assert.ok(item.count > 0, `${item.key} is only listed when there is something to do`);
      assert.ok(item.target?.tab, `${item.key} opens a specific section`);
    }
    assert.equal(new Set(attention.map((item) => item.key)).size, attention.length, 'no duplicate tasks');

    const light = await call(fn['admin-dashboard'], owner, 'GET', '/api/admin/dashboard?view=attention');
    assert.equal(light.status, 200, light.text);
    assert.equal(typeof light.body.total, 'number');
    assert.deepEqual(light.body.attention.map((item) => item.key).sort(), attention.map((item) => item.key).sort());

    const bad = await call(fn['admin-dashboard'], owner, 'GET', '/api/admin/dashboard?period=custom&from=2026-02-10&to=2026-01-01');
    assert.ok(bad.status >= 400 && bad.status < 500, `invalid custom range is refused (${bad.status})`);
  });

  test('a new message appears in Needs Attention and clears once read', async () => {
    const before = await call(fn['admin-dashboard'], owner, 'GET', '/api/admin/dashboard?view=attention');
    assert.ok(!before.body.attention.some((item) => item.key === 'messages'));
    // Messages are only reachable through the restricted role, as in production.
    const memberMessages = (await import('../netlify/functions/member-messages.mjs')).default;
    const sent = await call(memberMessages, members[2], 'POST', '/api/member/messages', { message: 'A question about the guide.' });
    assert.ok([200, 201].includes(sent.status), sent.text);
    const during = await call(fn['admin-dashboard'], owner, 'GET', '/api/admin/dashboard?view=attention');
    const item = during.body.attention.find((entry) => entry.key === 'messages' || entry.key === 'member_support');
    assert.ok(item, 'the new message is listed');
    const list = await call(fn['admin-messages'], owner, 'GET', '/api/admin/messages?status=new');
    assert.equal(list.status, 200, list.text);
    assert.ok(list.body.total >= 1);
    const read = await call(fn['admin-messages'], owner, 'PATCH', '/api/admin/messages', { id: list.body.messages[0].id, status: 'read' });
    assert.equal(read.status, 200, read.text);
    const afterRead = await call(fn['admin-dashboard'], owner, 'GET', '/api/admin/dashboard?view=attention');
    assert.ok(!afterRead.body.attention.some((entry) => entry.key === item.key && entry.count >= item.count));
  });

  test('member lists are paged with server totals and cross-page selection', async () => {
    const page1 = await call(fn['admin-members'], owner, 'GET', '/api/admin/members?pageSize=5&page=1');
    assert.equal(page1.status, 200, page1.text);
    const [{ n: total }] = (await db.query('SELECT COUNT(*)::int AS n FROM profiles')).rows;
    assert.equal(page1.body.total, total);
    assert.equal(page1.body.members.length, 5);
    assert.equal(page1.body.pages, Math.ceil(total / 5));
    const page2 = await call(fn['admin-members'], owner, 'GET', '/api/admin/members?pageSize=5&page=2');
    assert.equal(page2.status, 200);
    const overlap = page2.body.members.filter((member) => page1.body.members.some((other) => other.id === member.id));
    assert.equal(overlap.length, 0, 'pages do not repeat members');
    const ids = await call(fn['admin-members'], owner, 'GET', '/api/admin/members?view=ids');
    assert.equal(ids.status, 200, ids.text);
    assert.equal(ids.body.total, total);
    assert.equal(ids.body.ids.length, total);
    const search = await call(fn['admin-members'], owner, 'GET', `/api/admin/members?q=${encodeURIComponent(members[3].email)}`);
    assert.equal(search.body.total, 1);
    const none = await call(fn['admin-members'], owner, 'GET', '/api/admin/members?filter=optional_none');
    assert.equal(none.status, 200, none.text);
    const referrals = await call(fn['admin-members'], owner, 'GET', '/api/admin/members?view=referrals&milestone=opened');
    assert.equal(referrals.status, 200, referrals.text);
    assert.equal(referrals.body.milestone, 'opened');
    assert.equal(referrals.body.total, 0);
  });

  test('System status never shows secret values', async () => {
    const result = await call(fn['admin-system-status'], owner, 'GET', '/api/admin/system-status');
    assert.equal(result.status, 200, result.text);
    assert.ok(Array.isArray(result.body.checks) && result.body.checks.length >= 8);
    const allowed = ['Working', 'Needs attention', 'Configuration required', 'Unable to verify'];
    for (const check of result.body.checks) assert.ok(allowed.includes(check.label), `${check.key}: ${check.label}`);
    assert.ok(!result.text.includes(process.env.RESEND_WEBHOOK_SECRET));
    assert.ok(!result.text.includes(process.env.NETLIFY_DB_URL));
    const database = result.body.checks.find((check) => check.key === 'database');
    assert.equal(database.label, 'Working');
    const migrations = result.body.checks.find((check) => check.key === 'migrations');
    assert.ok(migrations, 'migrations are checked');
  });

  test('admins cannot remove their own access or the last owner', async () => {
    const countOwners = async () => (await db.query("SELECT COUNT(*)::int AS n FROM member_admins WHERE role = 'owner'")).rows[0].n;
    const ownersBefore = await countOwners();
    const self = await call(fn['admin-access'], owner, 'DELETE', '/api/admin/access', { email: owner.email });
    assert.equal(self.status, 409);
    const selfRole = await call(fn['admin-access'], owner, 'PATCH', '/api/admin/access', { email: owner.email, role: 'admin' });
    assert.equal(selfRole.status, 409);
    assert.equal(await countOwners(), ownersBefore, 'no owner was removed or demoted');
    const [mine] = (await db.query('SELECT role FROM member_admins WHERE email = $1', [owner.email])).rows;
    assert.equal(mine.role, 'owner');
    const log = await call(fn['admin-access'], owner, 'GET', '/api/admin/access?page=1&pageSize=10');
    assert.equal(log.status, 200, log.text);
    assert.equal(typeof log.body.total, 'number');
    const commerce = await call(fn['admin-access'], owner, 'GET', '/api/admin/access?log=commerce');
    assert.equal(commerce.status, 200, commerce.text);
  });

  test('a paid draft product typed as £4.99 is saved as 499 pence and stays a draft', async () => {
    const [category] = (await db.query('SELECT slug FROM education_categories ORDER BY slug LIMIT 1')).rows;
    const body = {
      slug: 'team-area-test-guide', category: category.slug, title: 'Team area test guide', author: 'Unboxed Together', summary: 'Test only.',
      status: 'draft', price_type: 'paid', price: '£4.99', currency: 'gbp', online: true, downloadable: false, printable: false, watermark: true, tiers: [],
    };
    const saved = await call(fn['admin-education'], owner, 'POST', '/api/admin/education/product', body, { deploy: { context: 'deploy-preview' } });
    assert.equal(saved.status, 200, saved.text);
    const [price] = (await db.query('SELECT amount, livemode FROM education_prices WHERE product = $1 AND active', [body.slug])).rows;
    assert.equal(price.amount, 499);
    assert.equal(price.livemode, false, 'a preview never writes a live price');
    const [product] = (await db.query('SELECT status FROM education_products WHERE slug = $1', [body.slug])).rows;
    assert.equal(product.status, 'draft');
    const wrong = await call(fn['admin-education'], owner, 'POST', '/api/admin/education/product', { ...body, price: '4.999' }, { deploy: { context: 'deploy-preview' } });
    assert.equal(wrong.status, 400);
    assert.match(wrong.body.error, /pounds and pence/);
    const publish = await call(fn['admin-education'], owner, 'POST', '/api/admin/education/product', { ...body, status: 'published' }, { deploy: { context: 'deploy-preview' } });
    assert.equal(publish.status, 409, 'cannot publish without an edition');
    assert.match(publish.body.error, /Save as Draft|save as Draft/);
    const settings = await call(fn['admin-education'], owner, 'GET', '/api/admin/education/settings', undefined, { deploy: { context: 'deploy-preview' } });
    const readiness = settings.body.readiness.find((item) => item.slug === body.slug);
    assert.ok(readiness.missing.length > 0, 'it explains what is missing');
    assert.equal(readiness.needsAttention, false, 'a draft is not flagged as needing attention');
  });

  test('Barcode Challenge figures are not capped and testimonials are paged', async () => {
    const stats = await call(fn['admin-barcode-challenge'], owner, 'GET', '/api/admin/barcode-challenge');
    assert.equal(stats.status, 200, stats.text);
    for (const key of ['participants', 'awaitingStartDate', 'laterStartDate', 'activeNow', 'completed', 'withdrawn', 'uniqueDownloadUsers', 'baselinesCompleted', 'finalAssessments', 'outstandingAssessments', 'testimonialsPending']) {
      assert.equal(typeof stats.body.totals[key], 'number', key);
    }
    assert.deepEqual(stats.body.milestones.map((item) => item.key), ['baseline', 'week1', 'week2', 'week3', 'week4', 'final']);
    const testimonials = await call(fn['admin-barcode-challenge'], owner, 'GET', '/api/admin/barcode-challenge?view=testimonials&status=submitted');
    assert.equal(testimonials.status, 200, testimonials.text);
    assert.equal(testimonials.body.page, 1);
    assert.equal(typeof testimonials.body.counts.submitted, 'number');
  });
});
