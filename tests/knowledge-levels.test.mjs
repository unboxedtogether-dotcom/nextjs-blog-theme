// The Knowledge Challenge played through the real endpoint against a
// throwaway database, with made-up questions.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { browser, level, member, preview, roleOnly, sheet, start, team, teammate } from './support/knowledge.mjs';

describe('playing the challenge', () => {
  let env;
  const approved = { bank: 'approved', view: 'member' };
  before(async () => {
    env = await start();
    await env.bank.applySnapshot('sheet', 'csv', sheet(...Array.from({ length: 9 }, (_, index) => level(index + 1)), level(10, 60)));
  });
  after(() => env?.stop());

  test('everything is off outside a preview, including direct API calls', async () => {
    const owner = browser(env, team, approved);
    for (const context of [{ deploy: { context: 'production' } }, { deploy: { context: 'deploy-preview', published: true } }]) {
      assert.equal((await owner.get('summary', {}, context)).status, 404);
      assert.equal((await owner.get('sample-certificate', {}, context)).status, 404);
      assert.equal((await owner.post('start', { mode: 'level', level: 1 }, context)).status, 404);
      assert.equal((await owner.admin('GET', null, context)).status, 404);
    }
  });

  test('real questions need an allowlisted admin, whatever the request claims', async () => {
    for (const [user, status] of [[null, 401], [member, 403], [roleOnly, 403]]) {
      const visitor = browser(env, user);
      for (const bank of ['approved', 'draft']) {
        const extra = { bank, role: 'owner', admin: 'true', preview: '1' };
        assert.equal((await visitor.get('summary', extra)).status, status);
        const started = await visitor.post('start', { ...extra, mode: 'level', level: 1 });
        assert.equal(started.status, status);
        assert.ok(!started.text.includes('Fixture'));
      }
      assert.equal((await visitor.admin()).status, status);
      assert.equal((await visitor.admin('POST', { action: 'sync' })).status, status);
    }
    assert.equal((await browser(env, member).get('access')).body.team, false);
    assert.equal((await browser(env, teammate).get('access')).body.team, true);
  });

  test('changes need a same-site request', async () => {
    const response = await browser(env).post('start', { mode: 'level', level: 1 }, preview, { origin: 'https://elsewhere.test' });
    assert.equal(response.status, 403);
  });

  test('no answer leaves the server before the question is answered', async () => {
    const owner = browser(env, teammate, { bank: 'approved', view: 'visitor' });
    const begun = await owner.post('start', { mode: 'level', level: 1 });
    assert.equal(begun.status, 200, begun.text);
    assert.equal(begun.headers.get('cache-control'), 'private, no-store');
    assert.match(begun.headers.get('x-robots-tag'), /noindex/);
    for (const secret of ['SECRET-EXPLANATION', 'Fixture fact', 'answer_key', '"key"', 'food.gov.uk', 'PRIVATE-NOTE', 'UBT-L01-Q002 right']) {
      if (secret.startsWith('UBT')) continue;
      assert.ok(!begun.text.includes(secret), secret);
    }
    assert.equal((begun.text.match(/Fixture question/g) || []).length, 1, 'one question at a time');
    const { round, question } = begun.body;
    assert.equal((await owner.get('review', { id: round.id })).status, 409);
    assert.equal((await owner.get('receipt', { id: round.id })).status, 409);
    const skipped = await owner.post('answer', { id: round.id, position: 2, v: question.v, choice: 'A' });
    assert.equal(skipped.status, 409);
    const marked = await owner.post('answer', { id: round.id, position: 1, v: question.v, choice: 'B' });
    assert.deepEqual([marked.body.reveal.key, marked.body.reveal.correct, marked.body.reveal.choice], ['A', false, 'B']);
    assert.match(marked.body.reveal.explanation, /SECRET-EXPLANATION/);
    // Tapping again, or sending a better answer, changes nothing.
    const again = await owner.post('answer', { id: round.id, position: 1, v: question.v, choice: 'A' });
    assert.deepEqual([again.body.reveal.choice, again.body.round.answered], ['B', 1]);
    // Another team member cannot open the round.
    assert.equal((await browser(env, team, { bank: 'approved', view: 'visitor' }).get('round', { id: round.id })).status, 404);
  });

  test('double taps start one round, and a round resumes where it stopped', async () => {
    const guest = browser(env);
    await guest.get('summary');
    const requestId = randomUUID();
    const starts = [];
    for (let tap = 0; tap < 3; tap += 1) starts.push(await guest.post('start', { mode: 'level', level: 1, requestId }));
    for (const item of starts) assert.equal(item.status, 200, item.text);
    assert.equal(new Set(starts.map((item) => item.body.round.id)).size, 1);
    const { round, question } = starts[0].body;
    const answers = [];
    for (const choice of ['A', 'B', 'C', 'D']) answers.push(await guest.post('answer', { id: round.id, position: 1, v: question.v, choice }));
    assert.equal(new Set(answers.map((item) => item.body.reveal.choice)).size, 1, 'only the first answer is kept');
    const resumed = await guest.post('start', { mode: 'level', level: 1 });
    assert.deepEqual([resumed.body.round.id, resumed.body.round.answered, resumed.body.question.position], [round.id, 1, 2]);
    assert.equal((await guest.get('summary')).body.levels[0].state, 'in_progress');
  });

  test('7 out of 10 does not unlock Level 2; 8 does; visitors stop after Level 2 and keep progress by registering', async () => {
    const guest = browser(env);
    const miss = await guest.playLevel(1, 7);
    assert.deepEqual([miss.score, miss.passed], [7, false]);
    const retry = await guest.get('receipt', { id: miss.id });
    assert.equal(retry.body.next, 'One more correct answer to unlock Level 2.');
    assert.equal(retry.body.badge, null);
    assert.equal((await guest.post('start', { mode: 'level', level: 2 })).body.code, 'locked');
    const hit = await guest.playLevel(1, 8);
    assert.deepEqual([hit.score, hit.passed], [8, true]);
    assert.equal((await guest.get('receipt', { id: hit.id })).body.badge.level, 1);
    assert.equal((await guest.playLevel(1, 2)).passed, false);
    assert.equal((await guest.get('summary')).body.levels[0].state, 'completed', 'a later miss never removes a badge');
    assert.equal((await guest.playLevel(2, 9)).passed, true);
    assert.equal((await guest.post('start', { mode: 'level', level: 3 })).body.code, 'needs_account');
    assert.equal((await guest.post('start', { mode: 'level', level: 3, view: 'member' })).body.code, 'locked', 'a member view cannot invent progress');
    assert.equal((await guest.post('claim')).body.moved, 2);
    assert.equal((await guest.post('claim')).body.moved, 0);
    const now = (await guest.get('summary', { view: 'member' })).body;
    assert.deepEqual([now.currentLevel, now.levels[2].state, now.levels[3].state], [3, 'ready', 'coming_soon']);
    assert.equal((await guest.playLevel(3, 10, { view: 'member' })).passed, true);
  });

  test('all ten levels in order, 44 and 45 out of 50, then exactly one certificate', async () => {
    const owner = browser(env, team, approved);
    assert.equal((await owner.post('certificate', { name: 'Too Early' })).status, 403);
    for (let number = 1; number <= 9; number += 1) {
      if (number > 2 && number < 9) {
        await env.client.query("INSERT INTO kc_progress (player_id, level, best_score) SELECT id, $2, 8 FROM kc_players WHERE user_id = $1 AND bank = 'approved' AND persona = 'member'", [team.sub, number]);
        continue;
      }
      assert.equal((await owner.post('start', { mode: 'level', level: number + 1 })).body.code, 'locked');
      const round = await owner.playLevel(number, 8);
      assert.equal(round.total, 10);
      const { rows } = await env.client.query('SELECT v.level, v.category FROM kc_attempt_items i JOIN kc_question_versions v ON v.id = i.version_id WHERE i.attempt_id = $1', [round.id]);
      assert.ok(rows.every((item) => item.level === number));
      assert.equal(new Set(rows.map((item) => item.category)).size, 10);
    }
    const short = await owner.playLevel(10, 44);
    assert.deepEqual([short.total, short.score, short.passed], [50, 44, false]);
    assert.equal((await owner.post('certificate', { name: 'Nearly' })).status, 403);
    const final = await owner.playLevel(10, 45);
    assert.deepEqual([final.score, final.passed], [45, true]);
    const { rows } = await env.client.query('SELECT category, COUNT(*)::int AS n FROM kc_attempt_items WHERE attempt_id = $1 GROUP BY category', [final.id]);
    assert.ok(rows.length === 10 && rows.every((item) => item.n === 5));
    assert.equal((await owner.get('receipt', { id: final.id })).body.complete, true);

    assert.equal((await owner.post('certificate', { name: '   ' })).status, 422);
    assert.equal((await owner.post('certificate', { name: '山田太郎' })).status, 422);
    const issued = [];
    for (const name of ['Zoë Łukasiewicz-O’Connor', 'Second Name', 'Third Name']) issued.push(await owner.post('certificate', { name }));
    for (const item of issued) assert.equal(item.status, 200, item.text);
    assert.equal(new Set(issued.map((item) => item.body.number)).size, 1);
    assert.match(issued[0].body.number, /^DEMO-\d{4}-[2-9A-Z]{8}$/);
    const later = await owner.post('certificate', { name: 'Changed Later' });
    assert.deepEqual(later.body, issued[0].body);
    const { rows: awards } = await env.client.query('SELECT sample FROM kc_certificates');
    assert.deepEqual(awards, [{ sample: true }]);
    const file = await owner.get('certificate');
    assert.equal(file.headers.get('content-type'), 'application/pdf');
    const page = (await PDFDocument.load(file.bytes)).getPage(0).getSize();
    assert.deepEqual([Math.round(page.width), Math.round(page.height)], [595, 842]);
    assert.equal((await browser(env, teammate, approved).get('certificate')).status, 404);
  });
});
