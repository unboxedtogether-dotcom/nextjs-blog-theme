// The Knowledge Challenge daily, friend, practice and draft play, privacy
// and withdrawals, through the real endpoint with made-up questions.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { CATEGORIES } from '../utils/knowledge/config.mjs';
import { browser, level, member, origin, sheet, signInAs, start, team, teammate } from './support/knowledge.mjs';

describe('daily, friends, practice and privacy', () => {
  let env;
  const approved = { bank: 'approved', view: 'member' };
  before(async () => {
    env = await start();
    await env.bank.applySnapshot('sheet', 'csv', sheet(...Array.from({ length: 9 }, (_, index) => level(index + 1)), level(10, 60)));
  });
  after(() => env?.stop());

  test('draft tests stay apart: no progress, sharing, certificate or public access', async () => {
    const owner = browser(env, team, { bank: 'draft' });
    const before = (await env.client.query('SELECT COUNT(*)::int AS n FROM kc_progress')).rows[0].n;
    const round = await owner.playLevel(7, 10);
    assert.deepEqual([round.passed, round.draft], [true, true]);
    assert.equal((await env.client.query('SELECT COUNT(*)::int AS n FROM kc_progress')).rows[0].n, before);
    const slip = (await owner.get('receipt', { id: round.id })).body;
    assert.deepEqual([slip.canShare, slip.draft, slip.badge, slip.unlocked], [false, true, null, null]);
    assert.equal((await owner.post('friend-link', { id: round.id })).status, 403);
    assert.equal((await owner.post('certificate', { name: 'Draft' })).status, 403);
    assert.equal((await owner.get('receipt', { id: round.id, bank: 'approved', view: 'member' })).status, 404);
    const batch = await owner.post('start', { batch: 'L03-B02' });
    assert.equal(batch.body.round.total, 5);
    assert.equal((await owner.admin('POST', { action: 'clear_drafts' })).status, 200);
    assert.equal((await env.client.query("SELECT COUNT(*)::int AS n FROM kc_players WHERE bank = 'draft'")).rows[0].n, 0);
  });

  test('the Daily Unbox is the same five for everyone, fixed all day, and never moves a level', async () => {
    const play = await import('../netlify/functions/_shared/knowledge/play.mjs');
    const first = browser(env);
    const second = browser(env);
    const [a, b] = [await first.post('start', { mode: 'daily' }), await second.post('start', { mode: 'daily' })];
    const ids = async (id) => (await env.client.query('SELECT question_id FROM kc_attempt_items WHERE attempt_id = $1 ORDER BY position', [id])).rows.map((item) => item.question_id);
    assert.deepEqual(await ids(a.body.round.id), await ids(b.body.round.id));
    assert.equal(new Set(await ids(a.body.round.id)).size, 5);
    await first.finish(a, 5);
    assert.equal((await first.post('start', { mode: 'daily' })).body.round.status, 'finished', 'one go per day');
    const state = (await first.get('summary')).body;
    assert.deepEqual([state.daily.score, state.currentLevel, state.levels[0].state], [5, 1, 'ready']);
    const days = [];
    for (const day of ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04']) days.push((await play.dailySet('demo', day)).map((item) => item.question_id));
    assert.deepEqual((await play.dailySet('demo', '2027-03-02')).map((item) => item.question_id), days[1]);
    assert.equal(new Set(days.flat()).size, 20, 'no repeats while there are unused questions');
  });

  test('a friend plays the same questions for their own score without seeing who sent it', async () => {
    const sender = browser(env);
    const round = await sender.playLevel(1, 9);
    const link = (await sender.post('friend-link', { id: round.id })).body;
    assert.match(link.token, /^[A-Za-z0-9_-]{32}$/);
    const stored = (await env.client.query('SELECT token_hash FROM kc_friend_links')).rows;
    assert.ok(!JSON.stringify(stored).includes(link.token), 'only a hash is stored');
    const friend = browser(env);
    const info = await friend.post('friend', { token: link.token });
    assert.deepEqual(Object.keys(info.body).sort(), ['bank', 'expiresAt', 'level', 'levelName', 'total']);
    const played = await friend.finish(await friend.post('start', { mode: 'friend', token: link.token }), 3, {}, { everyQuestion: true });
    assert.deepEqual([played.score, played.passed], [3, null]);
    const ids = async (id) => (await env.client.query('SELECT question_id FROM kc_attempt_items WHERE attempt_id = $1 ORDER BY position', [id])).rows.map((item) => item.question_id);
    assert.deepEqual(await ids(played.id), await ids(round.id));
    assert.equal((await friend.get('summary')).body.levels[0].state, 'ready');
    assert.equal((await friend.get('review', { id: round.id })).status, 404);
    assert.equal((await sender.get('round', { id: played.id })).status, 404);
    await env.client.query("UPDATE kc_friend_links SET expires_at = NOW() - INTERVAL '1 minute'");
    assert.equal((await browser(env).post('friend', { token: link.token })).status, 404);
  });

  test('links to real questions work for the team only, and respect level access', async () => {
    const owner = browser(env, team, approved);
    await owner.get('summary');
    await env.client.query("INSERT INTO kc_progress (player_id, level, best_score) SELECT p.id, l, 8 FROM kc_players p, generate_series(1, 2) l WHERE p.user_id = $1 AND p.bank = 'approved' AND p.persona = 'member'", [team.sub]);
    const pass = await owner.playLevel(3, 8);
    const { token } = (await owner.post('friend-link', { id: pass.id })).body;
    const outsider = browser(env, member);
    assert.equal((await outsider.post('friend', { token })).status, 404);
    assert.equal((await outsider.post('start', { mode: 'friend', token })).status, 404);
    assert.equal((await outsider.post('start', { mode: 'friend', token, bank: 'approved' })).status, 403);
    assert.equal((await browser(env, teammate, { bank: 'approved', view: 'visitor' }).post('friend', { token })).body.code, 'needs_account');
    assert.equal((await browser(env, teammate, approved).post('friend', { token })).body.code, 'locked');
  });

  test('practice uses chosen topics, five at most, and never changes levels', async () => {
    const guest = browser(env);
    const round = await guest.post('start', { mode: 'practice', categories: ['Additives', 'Nonsense'] });
    assert.equal(round.body.round.total, 2, 'fewer when fewer exist');
    assert.equal(round.body.question.category, 'Additives');
    await guest.finish(round, 2);
    const state = (await guest.get('summary')).body;
    assert.equal(state.levels[0].state, 'ready');
    assert.deepEqual(state.stats.topics.find((item) => item.category === 'Additives'), { category: 'Additives', attempted: 2, correct: 2, accuracy: 100, enough: false });
    assert.equal((await browser(env).post('start', { mode: 'practice' })).body.code, 'practice');
  });

  test('a withdrawn question is swapped mid-round, and an edit does not change a round in play', async () => {
    const owner = browser(env, teammate, approved);
    const begun = await owner.post('start', { mode: 'level', level: 1 });
    const [{ question_id: id }] = (await env.client.query('SELECT question_id FROM kc_attempt_items WHERE attempt_id = $1 AND position = 1', [begun.body.round.id])).rows;
    const number = Number(id.slice(-3));
    const bank = (over) => sheet(...Array.from({ length: 9 }, (_, index) => level(index + 1)).map((rows, index) => (index ? rows : rows.map((cells, at) => (at + 1 === number ? over(cells) : cells)))), level(10, 60));
    const edited = bank((cells) => cells.map((cell, at) => (at === 3 ? 'Edited wording?' : cell)));
    await env.bank.applySnapshot('sheet', 'csv', edited);
    const same = (await owner.get('round', { id: begun.body.round.id })).body;
    assert.deepEqual([same.question.v, same.question.question], [begun.body.question.v, begun.body.question.question]);
    await env.bank.applySnapshot('sheet', 'csv', bank((cells) => cells.map((cell, at) => (at === 18 ? 'Draft' : cell))));
    const stale = await owner.post('answer', { id: begun.body.round.id, position: 1, v: begun.body.question.v, choice: 'A' });
    assert.deepEqual([stale.status, stale.body.code], [409, 'replaced']);
    const swapped = (await owner.get('round', { id: begun.body.round.id })).body;
    assert.notEqual(swapped.question.v, begun.body.question.v);
    assert.equal(swapped.question.category, begun.body.question.category);
    assert.equal((await owner.finish({ body: swapped }, 10)).score, 10);
  });

  test('receipts name only what happened, and the data download and deletion include the quiz', async () => {
    const owner = browser(env, teammate, approved);
    const { recent } = (await owner.get('summary')).body;
    const slip = await owner.get('receipt', { id: recent[0].id });
    assert.ok(!slip.text.includes(teammate.name) && !slip.text.includes(teammate.email) && !slip.text.includes(teammate.sub) && !slip.text.includes('PRIVATE-NOTE'));
    assert.equal(slip.body.revisit, null);
    const exportData = (await import('../netlify/functions/member-export.mjs')).default;
    signInAs(teammate);
    const data = await (await exportData(new Request(`${origin}/api/forms/export?format=json`, { headers: { origin } }))).json();
    assert.ok(data.knowledgeChallenge.rounds.length && data.knowledgeChallenge.levelsPassed.length === 1);
    assert.ok(!JSON.stringify(data.knowledgeChallenge).includes('SECRET-EXPLANATION'));
    await env.client.query('DELETE FROM profiles WHERE id = $1', [teammate.sub]);
    assert.equal((await env.client.query('SELECT COUNT(*)::int AS n FROM kc_players WHERE user_id = $1', [teammate.sub])).rows[0].n, 0);
  });

  test('database rules stop the app role reading the bank or another player', async () => {
    const { withMemberAccess } = await import('../netlify/functions/_shared/member-access.mjs');
    for (const table of ['kc_questions', 'kc_question_versions', 'kc_settings', 'kc_sync_state', 'kc_daily_sets', 'kc_google_connection', 'kc_google_sign_ins']) await assert.rejects(withMemberAccess(team.sub, (query) => query(`SELECT 1 FROM ${table}`), 'admin'), /permission denied/);
    const rows = await withMemberAccess(team.sub, (query) => query('SELECT id FROM kc_attempts'));
    assert.equal(rows.length, 0);
    await assert.rejects(env.client.query("UPDATE kc_questions SET eligible = TRUE, all_approved = FALSE WHERE question_id = 'UBT-L01-Q001' AND bank = 'sheet'"), /check/);
  });

  test('the public sample certificate creates nothing', async () => {
    const count = async () => (await env.client.query('SELECT (SELECT COUNT(*) FROM kc_certificates)::int AS c, (SELECT COUNT(*) FROM kc_players)::int AS p')).rows[0];
    const before = await count();
    const file = await browser(env).get('sample-certificate', { name: 'Anaïs Wolfeschlegelsteinhausenbergerdorff-Featherstonehaugh' });
    assert.equal(file.headers.get('content-type'), 'application/pdf');
    assert.match((await PDFDocument.load(file.bytes)).getTitle(), /sample/);
    assert.deepEqual(await count(), before);
    assert.equal(CATEGORIES.length, 10);
  });
});
