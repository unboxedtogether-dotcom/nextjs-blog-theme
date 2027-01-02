// The Knowledge Challenge: reading and checking the question sheet, and the
// fixed rules. Uses made-up rows only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, readSheet, safeLink } from '../netlify/functions/_shared/knowledge/sheet.mjs';
import { demoSheet } from '../netlify/functions/_shared/knowledge/demo-bank.mjs';
import { choose, drawLevel, topicStats, unlockedLevel } from '../netlify/functions/_shared/knowledge/play.mjs';
import { buildReceipt, shorten } from '../netlify/functions/_shared/knowledge/receipt.mjs';
import { knowledgeEnabled } from '../netlify/functions/_shared/knowledge/gate.mjs';
import { CATEGORIES, passMark, retryMessage, roundSize, ukDateTime, ukDay } from '../utils/knowledge/config.mjs';
import { HEADER, row, sheet } from './support/knowledge.mjs';

const problems = (cells) => readSheet(sheet([cells]))[0].errors.map((item) => item.field);

describe('reading the sheet', () => {
  test('a good row passes, whatever the heading spacing and apostrophes', () => {
    const loose = HEADER.map((name) => (name === 'Let’s Unbox It' ? "  let's   Unbox it " : name === 'batch_id' ? 'Batch ID' : name.toUpperCase()));
    const [item] = readSheet([loose, row(1, 1)]);
    assert.deepEqual(item.errors, []);
    assert.equal(item.allApproved, true);
  });

  test('columns are found by name, and a missing or repeated heading stops the read', () => {
    const order = [20, ...HEADER.keys()].slice(0, 21);
    const moved = [order.map((i) => HEADER[i]), order.map((i) => row(2, 3)[i])];
    assert.deepEqual(readSheet(moved)[0].errors, []);
    assert.throws(() => readSheet([HEADER.filter((name) => name !== 'Key'), row(1, 1)]), /missing these headings: key/);
    assert.throws(() => readSheet([[...HEADER, 'Status'], row(1, 1)]), /more than once/);
  });

  test('blank, mismatched and unsafe values are refused', () => {
    assert.deepEqual(problems(row(1, 1, { id: 'Q1' })), ['Question ID']);
    assert.deepEqual(problems(row(1, 1, { level: '2' })), ['Level', 'batch_id']);
    assert.deepEqual(problems(row(1, 1, { level: '11' })), ['Level']);
    assert.deepEqual(problems(row(1, 1, { batch: 'L02-B01' })), ['batch_id']);
    assert.deepEqual(problems(row(1, 1, { category: 'Vitamins' })), ['Category']);
    assert.deepEqual(problems(row(1, 1, { question: ' ' })), ['Question']);
    assert.deepEqual(problems(row(1, 1, { d: '' })), ['Option D']);
    assert.deepEqual(problems(row(1, 1, { c: 'UBT-L01-Q001  WRONG one' })), ['Options']);
    assert.deepEqual(problems(row(1, 1, { key: 'E' })), ['Key']);
    assert.deepEqual(problems(row(1, 1, { key: 'B' })), ['Correct answer']);
    assert.deepEqual(problems(row(1, 1, { explanation: '' })), ['Let’s Unbox It']);
    for (const source of ['', 'http://www.food.gov.uk/', 'javascript:alert(1)', 'https://127.0.0.1/', 'https://localhost/', 'https://user:pw@food.gov.uk/', 'https://food.gov.uk:8443/', 'https://a.gov.uk https://b.gov.uk']) assert.deepEqual(problems(row(1, 1, { source })), ['Source URL'], source);
  });

  test('both rows that share an ID are refused, and empty rows are skipped', () => {
    const rows = readSheet(sheet([row(1, 1), [], ['', '', ''], row(1, 1, { question: 'Another?' }), row(1, 2)]));
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map((item) => item.rowNumber), [5, 8, 9]);
    assert.match(rows[0].errors[0].message, /row 8/);
    assert.match(rows[1].errors[0].message, /row 5/);
    assert.equal(rows[2].errors.length, 0);
  });

  test('only three exact approvals count', () => {
    for (const over of [{ lee: '' }, { trisha: 'Pending' }, { status: 'Draft' }, { status: 'In review' }, { lee: 'Revise' }, { trisha: 'Yes' }, { status: 'Approved?' }, { status: 'Not approved' }]) assert.equal(readSheet(sheet([row(1, 1, over)]))[0].allApproved, false, JSON.stringify(over));
    assert.equal(readSheet(sheet([row(1, 1, { status: ' approved ' })]))[0].allApproved, true);
  });

  test('review notes and instructions in cells are never carried through', () => {
    const [item] = readSheet(sheet([row(1, 1, { question: '=IMPORTXML("https://x.test") <script>alert(1)</script>' })]));
    assert.ok(!JSON.stringify(item).includes('PRIVATE-NOTE'));
    assert.equal(item.content.question, '=IMPORTXML("https://x.test") <script>alert(1)</script>', 'kept as plain text for React to escape');
  });

  test('unknown designs fall back to neutral artwork', () => {
    const [item] = readSheet([[...HEADER, 'visual type', 'asset_key'], [...row(1, 1), 'hologram', '../../secret.png']]);
    assert.deepEqual([item.errors, item.content.visualType, item.content.assetKey, item.warnings.length], [[], null, null, 2]);
  });

  test('CSV keeps commas, quotes and line breaks inside quoted cells', () => {
    assert.deepEqual(parseCsv('\ufeffa,"b, ""c""\r\nd",e\r\n,,\r\n"x",y,z'), [['a', 'b, "c"\r\nd', 'e'], ['', '', ''], ['x', 'y', 'z']]);
    assert.throws(() => parseCsv('a,"b'), /middle of a quoted cell/);
    assert.equal(safeLink('https://www.nhs.uk/a b'), null);
  });

  test('the fictional demo bank passes every check with full coverage of three levels', () => {
    const rows = readSheet(demoSheet());
    assert.deepEqual(rows.flatMap((item) => [...item.errors, ...item.warnings]), []);
    for (const level of [1, 2, 3]) for (const category of CATEGORIES) assert.ok(rows.some((item) => item.level === level && item.category === category));
  });
});

describe('rules', () => {
  const pool = [1, 2, 10].flatMap((level) => CATEGORIES.flatMap((category, c) => Array.from({ length: 10 }, (_, n) => ({ level, category, question_id: `${level}-${c}-${n}`, version_id: `${level}-${c}-${n}` }))));

  test('each round is balanced, unique and from one level', () => {
    for (let run = 0; run < 40; run += 1) for (const level of [1, 2, 10]) {
      const set = drawLevel(pool, level, new Set(), new Set());
      assert.equal(set.length, roundSize(level));
      assert.equal(new Set(set.map((item) => item.question_id)).size, set.length);
      assert.ok(set.every((item) => item.level === level));
      for (const category of CATEGORIES) assert.equal(set.filter((item) => item.category === category).length, level === 10 ? 5 : 1);
    }
  });

  test('unseen questions come first and the last set comes last', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => ({ question_id: id }));
    for (let run = 0; run < 30; run += 1) {
      assert.deepEqual(choose(list, 1, new Set(['a', 'b', 'c']), new Set(['c'])).map((item) => item.question_id), ['d']);
      assert.ok(['a', 'b'].includes(choose(list, 2, new Set(['a', 'b', 'c', 'd']), new Set(['c', 'd']))[0].question_id));
    }
  });

  test('pass marks and retry wording', () => {
    assert.deepEqual([passMark(1), passMark(9), passMark(10), roundSize(10)], [8, 8, 45, 50]);
    assert.equal(retryMessage(1, 7), 'One more correct answer to unlock Level 2.');
    assert.equal(retryMessage(2, 5), 'Three more correct answers to unlock Level 3.');
    assert.equal(retryMessage(10, 44), 'One more correct answer to complete the challenge.');
  });

  test('levels open only in order', () => {
    assert.equal(unlockedLevel(new Set()), 1);
    assert.equal(unlockedLevel(new Set([1, 3])), 2);
    assert.equal(unlockedLevel(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])), 10);
  });

  test('the day changes at UK midnight in winter and summer', () => {
    assert.equal(ukDay(new Date('2027-01-02T23:59:59Z')), '2027-01-02');
    assert.equal(ukDay(new Date('2027-01-03T00:00:00Z')), '2027-01-03');
    assert.equal(ukDay(new Date('2027-06-30T22:59:59Z')), '2027-06-30');
    assert.equal(ukDay(new Date('2027-06-30T23:00:00Z')), '2027-07-01');
    assert.match(ukDateTime('2027-06-30T23:05:00Z'), /01\/07\/2027.*00:05/);
  });

  test('topics need enough answers, and ties are all named', () => {
    assert.deepEqual(topicStats([{ category: 'Additives', attempted: 1, correct: 0 }]).weakest, []);
    const tied = topicStats([{ category: 'Additives', attempted: 5, correct: 2 }, { category: 'Digestion', attempted: 10, correct: 4 }, { category: 'Food labels', attempted: 6, correct: 6 }]);
    assert.deepEqual([tied.weakest, tied.strongest], [['Additives', 'Digestion'], ['Food labels']]);
    const level = topicStats([{ category: 'Additives', attempted: 5, correct: 5 }, { category: 'Digestion', attempted: 6, correct: 6 }]);
    assert.deepEqual([level.weakest, level.strongest], [[], []]);
  });

  test('a perfect receipt never invents a weak topic and a near miss is encouraging', () => {
    const answers = (right) => CATEGORIES.map((category, index) => ({ category, correct: index < right, content: { explanation: `About ${category}.`, didYouKnow: null, shoppingTip: null } }));
    const attempt = (score) => ({ id: 'x', mode: 'level', level: 1, score, total: 10, pass_mark: 8, passed: score >= 8, finished_at: '2027-01-02T12:00:00Z', first_pass: true });
    const stats = topicStats([]);
    const perfect = buildReceipt({ attempt: attempt(10), answers: answers(10), stats, nextReady: true });
    assert.deepEqual([perfect.revisit, perfect.strongest, perfect.unlocked, perfect.badge.level, perfect.gotRight.length], [null, null, 2, 1, 3]);
    const close = buildReceipt({ attempt: attempt(7), answers: answers(7), stats });
    assert.deepEqual([close.badge, close.unlocked, close.next, close.headline], [null, null, 'One more correct answer to unlock Level 2.', 'So close']);
    assert.ok(CATEGORIES.slice(7).includes(close.revisit));
    assert.equal(shorten(`${'Long sentence here. '.repeat(20)}`, 50), 'Long sentence here. Long sentence here.');
  });

  test('the feature is off in production, on live hostnames and in unknown contexts', () => {
    const at = (host, deploy) => knowledgeEnabled(new Request(`https://${host}/api/knowledge-challenge/summary`), deploy ? { deploy } : undefined);
    const saved = process.env.CONTEXT;
    delete process.env.CONTEXT;
    assert.equal(at('deploy-preview-9--unboxedtogether.netlify.app', { context: 'deploy-preview' }), true);
    assert.equal(at('deploy-preview-9--unboxedtogether.netlify.app', { context: 'production' }), false);
    assert.equal(at('deploy-preview-9--unboxedtogether.netlify.app', { context: 'deploy-preview', published: true }), false);
    assert.equal(at('unboxedtogether.com', { context: 'deploy-preview' }), false);
    assert.equal(at('somewhere.netlify.app'), false);
    if (saved !== undefined) process.env.CONTEXT = saved;
  });
});
