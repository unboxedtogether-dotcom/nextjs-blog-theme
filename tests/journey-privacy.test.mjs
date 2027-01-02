// My Health Journey privacy: consent before health answers are stored,
// deletion, complete export, owner isolation, the admin hold, and keeping
// answers out of logs and analytics. Uses a throwaway local database built
// from the project's migrations and made-up accounts only.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { TestDatabase, verifyEmail } from './support/database.mjs';
import { challengeConsents } from '../utils/barcode-challenge/schedule.mjs';
import { HEALTH_NOTICE_VERSION } from '../utils/welcome-questionnaire.mjs';
import { pagePath } from '../utils/analytics.mjs';
import { buildTimeline, categoryWeeks, latestCategoryScores } from '../utils/progress-timeline.mjs';

const origin = 'https://journey.test';
const person = (name, roles = ['member']) => ({ sub: randomUUID(), email: `${name}@journey.test`, name: `Journey ${name}`, roles });
const alice = person('alice');
const bob = person('bob');
const leaver = person('leaver');
const signInAs = (who) => {
  globalThis.netlifyIdentityContext = who ? { user: { sub: who.sub, email: who.email, app_metadata: { roles: who.roles }, user_metadata: { full_name: who.name } } } : undefined;
};
async function call(handler, who, method, path, body) {
  signInAs(who);
  const response = await handler(new Request(`${origin}${path}`, { method, headers: { origin, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }));
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, text, body: json };
}
const secret = 'PRIVATE-HEALTH-MARKER';
const intentions = { why: ['Better sleep'], note: `${secret} intentions` };
const finals = { sleep: 'Better', learned: `${secret} final` };

describe('journey privacy', () => {
  let localDb;
  let db;
  let fn;
  const challenge = async (who, action, extra = {}) => {
    if (action === 'enrol') await verifyEmail(db, who); // only confirmed members can join
    return call(fn.challenge, who, 'POST', '/api/barcode-challenge', { action, ...extra });
  };
  const consented = (kind, answers) => ({ answers, consent: true, noticeVersion: challengeConsents[kind].version });
  const count = async (table, who, where = '') => (await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1 ${where}`, [who.sub])).rows[0].n;
  const consentLog = async (who, type) => (await db.query('SELECT action, notice_version FROM member_consent_events WHERE user_id = $1 AND consent_type = $2 ORDER BY recorded_at', [who.sub, type])).rows;
  const answerEverything = async (who) => {
    assert.equal((await challenge(who, 'enrol')).status, 200);
    await db.query("UPDATE challenge_participants SET start_date = CURRENT_DATE - 40, expected_completion_date = CURRENT_DATE - 11, status = 'active' WHERE user_id = $1", [who.sub]);
    for (const [kind, answers] of [['intentions', intentions], ['final_assessment', finals]]) {
      const saved = await challenge(who, kind, consented(kind, answers));
      assert.equal(saved.status, 200, saved.text);
    }
    assert.equal((await challenge(who, 'testimonial', { body: `${secret} experience shared`, publishConsent: false })).status, 200);
  };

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
      challenge: await load('barcode-challenge'), exportData: await load('member-export'), progress: await load('progress'), member: await load('member-data'),
      questionnaire: await load('questionnaire'), session: await load('admin-session'), access: await load('admin-access'), identity: await load('identity'),
    };
  });
  after(async () => {
    signInAs(null);
    await db?.end().catch(() => {});
    await localDb?.stop();
  });

  test('health intentions are refused without explicit, current consent', async () => {
    await challenge(alice, 'enrol');
    const none = await challenge(alice, 'intentions', { answers: intentions });
    assert.equal(none.status, 422);
    const truthy = await challenge(alice, 'intentions', { answers: intentions, consent: 'yes', noticeVersion: challengeConsents.intentions.version });
    assert.equal(truthy.status, 422, 'only a real tick counts');
    const stale = await challenge(alice, 'intentions', { answers: intentions, consent: true, noticeVersion: 'older' });
    assert.equal(stale.status, 409);
    assert.equal(await count('challenge_responses', alice), 0, 'nothing was stored');
    assert.deepEqual(await consentLog(alice, 'challenge_intentions'), []);
  });

  test('consent is recorded once, with the version shown', async () => {
    await answerEverything(alice);
    await challenge(alice, 'intentions', consented('intentions', { ...intentions, hope: ['Sleep'] }));
    assert.deepEqual(await consentLog(alice, 'challenge_intentions'), [{ action: 'given', notice_version: challengeConsents.intentions.version }]);
    assert.deepEqual(await consentLog(alice, 'challenge_assessment'), [{ action: 'given', notice_version: challengeConsents.final_assessment.version }]);
  });

  test('consent to earlier wording is asked for again, and old answers are left alone', async () => {
    const early = person('early');
    await challenge(early, 'enrol');
    await db.query("INSERT INTO challenge_responses (user_id, challenge_id, response_type, form_version, answers) VALUES ($1, 'barcode-30', 'intentions', 'intentions-v1', $2), ($1, 'barcode-30', 'final_assessment', 'final-v1', $2)", [early.sub, { note: 'before' }]);
    await db.query("INSERT INTO member_consent_events (user_id, consent_type, action, notice_version) VALUES ($1, 'challenge_assessment', 'given', 'challenge-assessment-notice-v1')", [early.sub]);
    const { body } = await call(fn.challenge, early, 'GET', '/api/barcode-challenge');
    assert.equal(body.intentionsNeedConsent, true);
    assert.equal(body.assessmentConsent, false, 'the box is not ticked in advance for new wording');
    assert.equal(body.intentions.answers.note, 'before');
    assert.equal(body.final.answers.note, 'before');
  });

  test('new welcome questionnaire consent records its version', async () => {
    const save = (section, answers, extra = {}) => call(fn.questionnaire, alice, 'PUT', '/api/questionnaire', { section, answers, idempotencyKey: randomUUID(), ...extra });
    assert.equal((await save(1, { preferredName: alice.name, email: alice.email, adultConfirmed: true })).status, 200);
    assert.equal((await save(3, { moodScore: 3 })).status, 403, 'no health page without consent');
    assert.equal((await save(2, { foodLikes: secret }, { healthConsent: true })).status, 200);
    assert.deepEqual(await consentLog(alice, 'health_information'), [{ action: 'given', notice_version: HEALTH_NOTICE_VERSION }]);
  });

  test('progress answers and drafts need consent first', async () => {
    const answers = { mood: 4 };
    for (const action of ['draft', 'submit']) {
      const refused = await call(fn.progress, bob, 'POST', '/api/progress', { action, formType: 'baseline_wellbeing', answers, idempotencyKey: randomUUID() });
      assert.equal(refused.status, 403);
    }
    assert.equal(await count('member_form_drafts', bob) + await count('member_form_submissions', bob), 0);
  });

  test('the export has every kind of record and nobody else’s', async () => {
    await answerEverything(bob);
    await call(fn.progress, alice, 'POST', '/api/progress', { action: 'consent', consent: true });
    const answers = { sleepQuality: 3, restedAfterSleep: 2, mood: 4, managingDemands: 3, energy: 3, focus: 3, regularMeals: 5, freshMeals: 4, fruitVeg: 2, movementDays: 3 };
    assert.equal((await call(fn.progress, alice, 'POST', '/api/progress', { action: 'submit', formType: 'baseline_wellbeing', answers, idempotencyKey: randomUUID() })).status, 200);
    assert.equal((await call(fn.progress, alice, 'POST', '/api/progress', { action: 'draft', formType: 'weekly_checkin', answers: { mood: 2 } })).status, 200);
    await db.query("INSERT INTO member_referrals (referrer_user_id, token, recipient_name) VALUES ($1, $2, 'Friend of Alice')", [alice.sub, 'a'.repeat(40)]);
    await db.query('INSERT INTO legacy_member_progress_checkins (user_id, sleep_score) VALUES ($1, 2)', [alice.sub]);
    const { status, body, text } = await call(fn.exportData, alice, 'GET', `/api/forms/export?format=json&user=${bob.sub}`);
    assert.equal(status, 200, text);
    assert.deepEqual(body.barcodeChallenge.answers.map((row) => row.response_type).sort(), ['final_assessment', 'intentions']);
    assert.equal(body.barcodeChallenge.participation.length, 1);
    assert.equal(body.barcodeChallenge.sharedExperiences.length, 1);
    assert.ok(body.barcodeChallenge.activity.length >= 2);
    assert.ok(body.baseline && body.drafts.length === 1 && body.scores.length === 1 && body.recordEvents.length > 0);
    assert.equal(body.referrals[0].recipient_name, 'Friend of Alice');
    assert.equal(body.earlierRecords.checkIns.length, 1);
    assert.ok(body.consentHistory.every((row) => row.notice_version || row.consent_type === 'marketing_email'));
    assert.ok(body.notIncluded.length > 0);
    for (const value of [bob.sub, bob.email, bob.name]) assert.ok(!text.includes(value));
  });

  // Fails when a table with member data is added without deciding about export.
  test('every table that holds member data is exported or deliberately left out', async () => {
    const { rows } = await db.query("SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name IN ('user_id', 'member_user_id', 'referrer_user_id', 'submitted_by_user_id', 'linked_member_user_id')");
    const source = ['member-records.mjs', 'knowledge/export.mjs'].map((file) => readFileSync(new URL(`../netlify/functions/_shared/${file}`, import.meta.url), 'utf8')).join('\n');
    const leftOut = ['member_admins', 'questionnaire_admin_access_log', 'email_outbox_backup_016', 'education_checkout_locks', 'education_reader_limits', 'membership_stripe_customers', 'kc_google_sign_ins'];
    assert.deepEqual(rows.map((row) => row.table_name).filter((table) => !leftOut.includes(table) && !new RegExp(`(FROM|JOIN) ${table}\\b`).test(source)), []);
  });

  test('deleting needs confirmation and only ever affects your own answers', async () => {
    assert.equal((await challenge(alice, 'delete_answers', { scope: 'all' })).status, 422);
    assert.equal((await challenge(alice, 'delete_answers', { scope: 'everything', confirm: true })).status, 422);
    const [{ id }] = (await db.query('SELECT id FROM challenge_testimonials WHERE user_id = $1', [bob.sub])).rows;
    assert.equal((await challenge(alice, 'delete_answers', { scope: 'testimonial', id, confirm: true, user_id: bob.sub })).status, 404);
    assert.equal((await call(fn.challenge, null, 'POST', '/api/barcode-challenge', { action: 'delete_answers', scope: 'all', confirm: true })).status, 401);

    const one = await challenge(alice, 'delete_answers', { scope: 'intentions', confirm: true, userId: bob.sub });
    assert.equal(one.status, 200, one.text);
    assert.equal(one.body.state.intentions, null);
    assert.equal(one.body.state.intentionsConsent, false);
    assert.ok(one.body.state.final, 'other answers stay');
    assert.equal((await consentLog(alice, 'challenge_intentions')).at(-1).action, 'withdrawn');

    assert.equal((await challenge(alice, 'complete')).status, 200);
    assert.equal((await challenge(alice, 'withdraw', { confirm: true })).status, 200);
    await db.query("UPDATE challenge_participants SET status = 'completed' WHERE user_id = $1", [alice.sub]);
    const all = await challenge(alice, 'delete_answers', { scope: 'all', confirm: true });
    assert.equal(all.status, 200, all.text);
    assert.equal(await count('challenge_responses', alice) + await count('challenge_testimonials', alice), 0);
    assert.equal(all.body.state.participant.status, 'completed', 'the challenge record stays');
    assert.equal(all.body.state.participant.finalAssessmentAt, null);
    assert.equal(all.body.state.milestones.length, 6);
    assert.ok(!all.text.includes(secret));

    assert.equal(await count('challenge_responses', bob), 2, 'the other member is untouched');
    assert.equal(await count('challenge_testimonials', bob), 1);
  });

  test('answers can still be deleted after withdrawing from the challenge', async () => {
    await challenge(bob, 'withdraw', { confirm: true });
    assert.equal(await count('challenge_responses', bob), 2, 'withdrawing alone keeps them, as the page says');
    assert.equal((await challenge(bob, 'delete_answers', { scope: 'all', confirm: true })).status, 200);
    assert.equal(await count('challenge_responses', bob), 0);
  });

  test('deleting a profile removes every Barcode and progress record', async () => {
    await answerEverything(leaver);
    await db.query('DELETE FROM profiles WHERE id = $1', [leaver.sub]);
    for (const table of ['challenge_participants', 'challenge_responses', 'challenge_testimonials', 'challenge_events', 'member_consent_events', 'member_form_submissions']) {
      assert.equal(await count(table, leaver), 0, table);
    }
    const kept = (await db.query('SELECT * FROM member_record_events WHERE user_id = $1', [leaver.sub])).rows;
    assert.ok(!JSON.stringify(kept).includes(secret), 'the activity log never holds answers');
  });

  test('a database error never puts answers in the log or the reply', async (t) => {
    const lines = [];
    t.mock.method(console, 'error', (...args) => lines.push(args));
    await db.query("ALTER TABLE challenge_responses ADD CONSTRAINT test_reject CHECK (answers->>'note' IS DISTINCT FROM 'PRIVATE-HEALTH-MARKER intentions') NOT VALID");
    try {
      const failed = await challenge(alice, 'enrol').then(() => challenge(alice, 'intentions', consented('intentions', intentions)));
      assert.equal(failed.status, 500);
      assert.ok(!failed.text.includes(secret));
      assert.deepEqual(lines, [['Barcode Challenge request failed', '23514']]);
      assert.equal(await count('member_consent_events', alice, "AND consent_type = 'challenge_intentions' AND action = 'given'"), 1, 'the consent rolled back with the answers');
    } finally {
      await db.query('ALTER TABLE challenge_responses DROP CONSTRAINT test_reject');
    }
  });

  test('admin entries need a verified email, and a held entry cannot be claimed', async () => {
    const owner = { ...person('owner', ['admin']) };
    const typo = { ...person('typo', ['admin']), email: 'unboxestogether@gmail.com' };
    const status = async (who) => (await call(fn.session, who, 'GET', '/api/admin/session')).status;
    await db.query("INSERT INTO member_admins (email, added_by, role) VALUES ($1, 'test', 'owner')", [owner.email]);
    assert.equal(await status(owner), 403, 'unverified email');
    await verifyEmail(db, owner);
    assert.equal(await status(owner), 200, 'a verified owner is let in');
    await db.query('UPDATE profiles SET email_verified_at = NULL WHERE id = $1', [owner.sub]);
    assert.equal(await status(owner), 200, 'an owner already linked is never locked out');

    await verifyEmail(db, typo);
    assert.equal(await status(typo), 403, 'on hold');
    const login = () => fn.identity.userLogin({ user: { id: typo.sub, email: typo.email, confirmedAt: new Date().toISOString(), appMetadata: { roles: ['member'] }, userMetadata: {} } });
    assert.equal(await login(), undefined, 'no admin role is handed out on login');
    const list = await call(fn.access, owner, 'GET', '/api/admin/access');
    assert.deepEqual(list.body.entries.filter((row) => row.owner_confirmation_required).map((row) => row.email), [typo.email]);

    // Already linked before the check: held while another owner can confirm it, kept if it is the only owner.
    await db.query('UPDATE member_admins SET user_id = $1 WHERE email = $2', [typo.sub, typo.email]);
    assert.equal(await status(typo), 403);
    await db.query('UPDATE member_admins SET user_id = NULL WHERE email = $1', [owner.email]);
    assert.equal(await status(typo), 200);
    assert.equal((await call(fn.access, typo, 'PATCH', '/api/admin/access', { email: typo.email, confirmed: true })).status, 409, 'cannot vouch for itself');
    await db.query('UPDATE member_admins SET user_id = $1 WHERE email = $2', [owner.sub, owner.email]);

    assert.equal((await call(fn.access, alice, 'PATCH', '/api/admin/access', { email: typo.email, confirmed: true })).status, 403);
    assert.equal((await call(fn.access, owner, 'PATCH', '/api/admin/access', { email: typo.email, confirmed: true })).status, 200);
    assert.equal(await status(typo), 200, 'works once an owner confirms it');
  });

  test('the dashboard summary has the member’s saved area scores and no invented ones', async () => {
    const mine = (await call(fn.member, alice, 'GET', '/api/member')).body.progress.categories;
    assert.ok(mine.length === 5 && mine.every((area) => area.score !== null && area.weekNumber === 0 && area.change === null));
    const none = (await call(fn.member, bob, 'GET', '/api/member')).body.progress.categories;
    assert.ok(none.length === 5 && none.every((area) => area.score === null));
  });
});

test('area history keeps gaps as gaps and uses real scores only', () => {
  const entry = (weekNumber, sleep, completeness = 'complete') => ({ weekNumber, completeness, overall: completeness === 'complete' ? 50 : null, categories: { sleep: { score: sleep }, mood: { score: null } } });
  const { weeks } = buildTimeline([entry(0, 40), entry(2, 55, 'incomplete'), entry(3, null, 'incomplete')], 4);
  assert.deepEqual(categoryWeeks(weeks, 'sleep').map((week) => [week.status, week.overall, week.change]), [
    ['complete', 40, null], ['missed', undefined, undefined], ['complete', 55, 15], ['incomplete', undefined, undefined], ['due', undefined, undefined],
  ]);
  const latest = latestCategoryScores(weeks);
  assert.deepEqual([latest[0].score, latest[0].weekNumber, latest[0].previousWeekNumber], [55, 2, 0]);
  assert.equal(latest[1].score, null);
});

test('member pages are never measured by analytics', () => {
  const pages = readdirSync(new URL('../pages/members/', import.meta.url)).filter((name) => name.endsWith('.js')).map((name) => name.replace('.js', '').replace('index', ''));
  for (const page of [...pages.map((name) => `/members/${name}`), '/members/forms?id=1', '/onboarding']) assert.equal(pagePath(page), null, page);
  // The health pages and the code behind them never call analytics with answers or scores.
  for (const file of ['components/members/HealthJourneyCard.js', 'components/progress/CategoryCharts.js', 'components/progress/ScoreTable.js', 'components/progress/ProgressPage.js', 'components/progress/CheckInForm.js', 'pages/members/barcode-challenge/index.js']) {
    assert.ok(!/analytics/.test(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')), file);
  }
});
