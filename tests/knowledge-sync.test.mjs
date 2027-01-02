// The Knowledge Challenge: keeping the question bank in step with the sheet.
// Google is replaced by made-up rows; no real spreadsheet is contacted.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SheetError } from '../netlify/functions/_shared/knowledge/sheet.mjs';
import { HEADER, browser, level, row, sheet, start, team, teammate } from './support/knowledge.mjs';

const toCsv = (rows) => [['UNBOXED TOGETHER'], ['The Knowledge Challenge, Level 1'], [''], ...rows].map((cells) => cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n');

describe('keeping the bank in step', () => {
  let env;
  let owner;
  let reads = 0;
  let answer = async () => sheet(level(1));
  const eligible = async () => (await env.client.query("SELECT question_id FROM kc_questions WHERE bank = 'sheet' AND eligible ORDER BY 1")).rows.map((item) => item.question_id);
  const sync = async (rows) => {
    if (rows) answer = async () => rows;
    await env.client.query("UPDATE kc_sync_state SET last_attempt_at = NOW() - INTERVAL '1 minute' WHERE bank = 'sheet'");
    return owner.admin('POST', { action: 'sync' });
  };
  before(async () => {
    env = await start();
    owner = browser(env, team);
  });
  after(() => env?.stop());

  test('with nothing set up it says so, and zero questions is a normal state', async () => {
    const panel = (await owner.admin()).body;
    assert.deepEqual([panel.status, panel.config.google.state, panel.totals.rows], ['not_connected', 'missing', 0]);
    assert.equal((await owner.admin('POST', { action: 'sync' })).status, 409);
    const state = (await owner.get('summary', { bank: 'approved' })).body;
    assert.ok(state.levels.every((item) => item.state === 'coming_soon'));
    assert.deepEqual(state.levels[9].missing[0], { category: 'Everyday food', have: 0, need: 5 });
  });

  test('an offline copy is checked the same way, is labelled, and is owner only', async () => {
    const helper = browser(env, teammate);
    const csv = toCsv(sheet([row(1, 1, { question: 'Commas, "quotes"\nand lines?' }), ...level(1, 30, { decision: 'Draft' }).slice(1), row(2, 1, { source: 'nope' })]));
    assert.equal((await helper.admin('POST', { action: 'import_csv', csv })).status, 403);
    const loaded = await owner.admin('POST', { action: 'import_csv', csv });
    assert.equal(loaded.status, 200, loaded.text);
    const { status } = loaded.body;
    assert.deepEqual([status.mode, status.status, status.totals], ['csv', 'not_connected', { rows: 31, approved: 1, drafts: 29, invalid: 1, needsReview: 0 }]);
    assert.deepEqual(status.report.issues, [{ row: 35, id: 'UBT-L02-Q001', field: 'Source URL', message: 'is not a single safe https:// address', level: 'error' }]);
    for (const secret of ['Fixture question', 'SECRET-EXPLANATION', 'PRIVATE-NOTE', 'Commas']) assert.ok(!loaded.text.includes(secret), secret);
    const broken = await owner.admin('POST', { action: 'import_csv', csv: 'a,b\n1,2\n\nx,y\n' });
    assert.equal(broken.status, 422);
    assert.equal((await owner.admin()).body.totals.rows, 31, 'a bad file changes nothing');
  });

  test('the Sheet ID is saved by an owner and never sent back', async () => {
    const id = 'FAKE-sheet-id-for-tests-0123456789';
    assert.equal((await browser(env, teammate).admin('POST', { action: 'save_sheet', sheet: id })).status, 403);
    assert.equal((await owner.admin('POST', { action: 'save_sheet', sheet: 'hello' })).status, 422);
    const saved = await owner.admin('POST', { action: 'save_sheet', sheet: `https://docs.google.com/spreadsheets/d/${id}/edit?usp=drivesdk` });
    assert.equal(saved.status, 200);
    assert.ok(!saved.text.includes(id) && !(await owner.admin()).text.includes(id));
    env.sheetClient.status = async () => ({ state: 'ready', missing: [], invalid: [] });
    env.sheetClient.read = async (config) => { reads += 1; assert.equal(config.id, id); return answer(); };
    assert.notEqual((await owner.admin()).body.status, 'not_connected');
  });

  test('approved rows become available, drafts do not', async () => {
    await sync(sheet(level(1, 20, { decision: 'Draft' })));
    const result = await sync(sheet(level(1, 20), level(2, 20, { decision: 'Draft' })));
    assert.equal(result.status, 200, result.text);
    assert.equal(result.body.status.status, 'connected');
    assert.equal((await eligible()).length, 20);
    assert.ok((await eligible()).every((id) => id.startsWith('UBT-L01')));
  });

  test('a new level appears with no code change, even part-filled', async () => {
    const result = await sync(sheet(level(1, 20), level(2, 20), level(3, 7)));
    assert.deepEqual([result.body.status.report.added, result.body.status.levels[2].total, result.body.status.levels[2].batches[0].batch], [7, 7, 'L03-B01']);
    const state = (await owner.get('summary', { bank: 'approved', view: 'member' })).body;
    assert.equal(state.levels[2].state, 'coming_soon');
    assert.equal(state.levels[2].missing.length, 3);
    assert.equal((await owner.post('start', { bank: 'draft', level: 3 })).body.code, 'coverage');
    assert.equal((await owner.post('start', { bank: 'draft', batch: 'L03-B01' })).body.round.total, 7);
  });

  test('withdrawing any approval, or deleting a row, removes the question', async () => {
    const rows = level(1, 20);
    rows[0] = row(1, 1, { trisha: 'Revise' });
    const result = await sync(sheet(rows.slice(0, 19)));
    assert.equal(result.body.status.report.withdrawn, 29);
    const now = await eligible();
    assert.ok(!now.includes('UBT-L01-Q001') && !now.includes('UBT-L01-Q020') && now.length === 18);
  });

  test('changing approved wording pauses it until it is reviewed again', async () => {
    await sync(sheet(level(1, 20)));
    const edited = level(1, 20);
    edited[4] = row(1, 5, { question: 'Changed after approval?' });
    const result = await sync(sheet(edited));
    assert.ok(!(await eligible()).includes('UBT-L01-Q005'));
    const [waiting] = result.body.status.review;
    assert.equal(waiting.id, 'UBT-L01-Q005');
    await sync(sheet(edited));
    assert.ok(!(await eligible()).includes('UBT-L01-Q005'), 'reading again does not wave it through');
    assert.equal((await owner.admin('POST', { action: 'confirm_revision', id: waiting.id, hash: waiting.hash })).status, 422);
    assert.equal((await owner.admin('POST', { action: 'confirm_revision', id: waiting.id, hash: 'old', checked: true })).status, 409);
    assert.equal((await owner.admin('POST', { action: 'confirm_revision', id: waiting.id, hash: waiting.hash, checked: true })).status, 200);
    assert.ok((await eligible()).includes('UBT-L01-Q005'));
    // The recommended route: back to Draft, edit, review, approve.
    edited[5] = row(1, 6, { question: 'Edited as a draft?', decision: 'Draft' });
    await sync(sheet(edited));
    edited[5] = row(1, 6, { question: 'Edited as a draft?' });
    assert.equal((await sync(sheet(edited))).body.status.review.length, 0);
    assert.ok((await eligible()).includes('UBT-L01-Q006'));
  });

  test('failed reads, broken headings and empty sheets keep the last good bank', async () => {
    const kept = await eligible();
    for (const fail of [async () => { throw new SheetError('TIMEOUT', 'Google did not answer in time.'); }, async () => { throw new Error('secret detail'); }, async () => [HEADER.slice(2), row(1, 1)], async () => [HEADER], async () => sheet(level(1, 20, { source: 'nope' }))]) {
      answer = fail;
      const result = await sync();
      assert.equal(result.status, 502);
      assert.ok(!result.text.includes('secret detail'));
      assert.deepEqual(await eligible(), kept);
      assert.equal(result.body.status.status, 'error');
      assert.ok(result.body.status.lastSuccessAt && result.body.status.lastError);
    }
    assert.equal((await sync(sheet(level(1, 20)))).body.status.lastError, null);
  });

  test('reads are shared and limited', async () => {
    answer = async () => { await new Promise((resolve) => { setTimeout(resolve, 150); }); return sheet(level(1, 20)); };
    await env.client.query("UPDATE kc_sync_state SET last_attempt_at = NOW() - INTERVAL '10 minutes' WHERE bank = 'sheet'");
    reads = 0;
    await Promise.all(Array.from({ length: 5 }, () => env.bank.refreshSheet()));
    assert.equal(reads, 1, 'five visitors cause one read');
    await owner.get('summary', { bank: 'approved' });
    assert.equal(reads, 1, 'nothing more for five minutes');
    await owner.admin('POST', { action: 'sync' });
    assert.equal(reads, 1, 'Sync now waits ten seconds');
  });
});
