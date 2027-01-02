import { createHash, randomBytes, randomInt } from 'node:crypto';
import { getDatabase } from '@netlify/database';
import { withMemberAccess } from '../member-access.mjs';
import {
  CATEGORIES, DAILY_SIZE, FINAL_LEVEL, FRIEND_LINK_DAYS, LEVELS, MIN_TOPIC_ANSWERS, PRACTICE_SIZE, VISITOR_MAX_LEVEL, levelName, passMark, perCategory, roundSize, ukDay,
} from '../../../../utils/knowledge/config.mjs';
import { chooseProduct } from '../../../../utils/knowledge/products.mjs';
import { levelCoverage, questionPool, transaction } from './bank.mjs';
import { buildReceipt } from './receipt.mjs';

// Rounds, scoring, progress and awards. Questions are chosen here, answers
// are marked here, and a solution leaves the server only for a question that
// this player has already answered.

const db = getDatabase();
const owner = async (text, params = []) => (await db.pool.query(text, params)).rows;
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export class PlayError extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.name = 'PlayError'; this.status = status; this.code = code; this.extra = extra; }
}

// ---- Players ---------------------------------------------------------------

export async function findPlayer({ bank, persona, userId = null, token = null, create = true }) {
  const tokenHash = token ? hashToken(token) : null;
  const find = () => owner('SELECT id, bank, persona, user_id FROM kc_players WHERE bank = $1 AND persona = $2 AND (user_id = $3 OR token_hash = $4)', [bank, persona, userId, tokenHash]);
  let [player] = await find();
  if (!player && create) {
    await owner('INSERT INTO kc_players (bank, persona, user_id, token_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [bank, persona, userId, tokenHash]);
    if (tokenHash) await owner("DELETE FROM kc_players WHERE bank = 'demo' AND user_id IS NULL AND created_at < NOW() - INTERVAL '30 days'");
    [player] = await find();
  }
  return player || null;
}

// Runs as the restricted role, limited by Row Level Security to this player.
const asPlayer = (player, work) => withMemberAccess(player.user_id || '', async (query) => {
  await query("SELECT set_config('app.kc_player_id', $1, TRUE)", [player.id]);
  return work(query);
});

// ---- Choosing questions ----------------------------------------------------

const shuffle = (list) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) { const j = randomInt(i + 1); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
};
// New questions first, then ones seen a while ago, then the last set.
export function choose(list, count, seen = new Set(), last = new Set()) {
  const rank = (row) => (last.has(row.question_id) ? 2 : seen.has(row.question_id) ? 1 : 0);
  return shuffle(list).sort((a, b) => rank(a) - rank(b)).slice(0, count);
}
export function drawLevel(pool, level, seen, last) {
  const need = perCategory(level);
  return shuffle(CATEGORIES.flatMap((category) => choose(pool.filter((row) => row.level === level && row.category === category), need, seen, last)));
}

async function history(player, mode, level) {
  const seen = await owner('SELECT DISTINCT i.question_id FROM kc_attempt_items i JOIN kc_attempts a ON a.id = i.attempt_id WHERE a.player_id = $1 AND i.choice IS NOT NULL', [player.id]);
  const last = await owner('SELECT question_id FROM kc_attempt_items WHERE attempt_id = (SELECT id FROM kc_attempts WHERE player_id = $1 AND mode = $2 AND level IS NOT DISTINCT FROM $3 ORDER BY started_at DESC LIMIT 1)', [player.id, mode, level]);
  return [new Set(seen.map((row) => row.question_id)), new Set(last.map((row) => row.question_id))];
}

// ---- Level rules -----------------------------------------------------------

const passedLevels = async (player) => new Set((await owner('SELECT level FROM kc_progress WHERE player_id = $1', [player.id])).map((row) => row.level));
// The highest level reached by passing every level before it, in order.
export function unlockedLevel(passed) {
  let level = 1;
  while (level < FINAL_LEVEL && passed.has(level)) level += 1;
  return level;
}
function checkAccess(player, level, passed) {
  if (player.persona === 'visitor' && level > VISITOR_MAX_LEVEL) throw new PlayError(403, 'needs_account', 'Create a free account to continue to Level 3 and beyond.');
  if (level > unlockedLevel(passed)) throw new PlayError(403, 'locked', `Pass Level ${level - 1} to unlock this level.`);
}

// ---- Starting a round ------------------------------------------------------

async function createAttempt(player, { mode, level = null, batch = null, day = null, linkId = null, mark = null, requestId, questions }) {
  const id = await asPlayer(player, async (query) => {
    const [row] = await query(`
      INSERT INTO kc_attempts (player_id, request_id, mode, level, batch_id, daily_date, friend_link_id, total, pass_mark)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING RETURNING id
    `, [player.id, requestId, mode, level, batch, day, linkId, questions.length, mark]);
    if (!row) return null;
    await query(`
      INSERT INTO kc_attempt_items (attempt_id, position, version_id, question_id, category)
      SELECT $1, r.position, r.version, r.question, r.category FROM jsonb_to_recordset($2::jsonb) AS r(position INT, version UUID, question TEXT, category TEXT)
    `, [row.id, JSON.stringify(questions.map((item, index) => ({ position: index + 1, version: item.version_id, question: item.question_id, category: item.category })))]);
    return row.id;
  });
  if (id) return id;
  // A double tap or a second tab got there first: carry on with that round.
  const existing = await findOpen(player, { mode, level, day, linkId, requestId });
  if (!existing) throw new PlayError(409, 'busy', 'That round could not be started. Please try again.');
  return existing;
}

async function findOpen(player, { mode, level = null, day = null, linkId = null, requestId = null }) {
  const [row] = await owner(`
    SELECT id FROM kc_attempts WHERE player_id = $1 AND (
      (request_id = $2) OR (mode = $3 AND status = 'active' AND mode IN ('level', 'practice', 'draft') AND level IS NOT DISTINCT FROM $4)
      OR (mode = 'daily' AND $3 = 'daily' AND daily_date = $5) OR (mode = 'friend' AND friend_link_id = $6)
    ) ORDER BY (request_id = $2) DESC, started_at DESC LIMIT 1
  `, [player.id, requestId, mode, level, day, linkId]);
  return row?.id || null;
}

export async function startRound(player, { mode, level, batch, categories, token, requestId, now = new Date() }) {
  if (player.bank === 'draft') return startDraft(player, { level, batch, requestId });
  if (mode === 'level') {
    if (!LEVELS[level - 1]) throw new PlayError(422, 'level', 'Choose a level from 1 to 10.');
    checkAccess(player, level, await passedLevels(player));
    const open = await findOpen(player, { mode, level, requestId });
    if (open) return open;
    const pool = await questionPool(player.bank);
    if (!levelCoverage(pool, level).ready) throw new PlayError(409, 'coming_soon', 'This level is still being written. Your progress is saved.');
    return createAttempt(player, { mode, level, mark: passMark(level), requestId, questions: drawLevel(pool, level, ...await history(player, mode, level)) });
  }
  if (mode === 'daily') {
    const day = ukDay(now);
    const open = await findOpen(player, { mode, day, requestId });
    if (open) return open;
    const set = await dailySet(player.bank, day);
    if (!set) throw new PlayError(409, 'daily_unavailable', 'Today’s Daily Unbox is not ready. Please try again later.');
    return createAttempt(player, { mode, day, requestId, questions: set });
  }
  if (mode === 'friend') {
    const link = await openFriendLink(token);
    if (link.bank !== player.bank) throw new PlayError(404, 'friend', 'This challenge link is not available.');
    checkFriendAccess(player, link, await passedLevels(player));
    const open = await findOpen(player, { mode, level: link.level, linkId: link.id, requestId });
    if (open) return open;
    return createAttempt(player, { mode, level: link.level, linkId: link.id, requestId, questions: await linkQuestions(link) });
  }
  if (mode === 'practice') return startPractice(player, { categories, requestId });
  throw new PlayError(422, 'mode', 'Choose what you would like to play.');
}

// Draft testing: any level or batch, kept entirely apart from real progress.
async function startDraft(player, { level, batch, requestId }) {
  const pool = await questionPool('draft');
  await owner("UPDATE kc_attempts SET status = 'interrupted', finished_at = NOW() WHERE player_id = $1 AND status = 'active' AND request_id <> $2", [player.id, requestId]);
  if (batch) {
    const questions = pool.filter((row) => row.batch_id === batch).sort((a, b) => a.row_number - b.row_number).slice(0, 50);
    if (!questions.length) throw new PlayError(409, 'empty', 'This batch has no questions that pass the checks yet.');
    return createAttempt(player, { mode: 'draft', level: questions[0].level, batch, requestId, questions });
  }
  if (!LEVELS[level - 1]) throw new PlayError(422, 'level', 'Choose a level from 1 to 10.');
  const { ready, missing } = levelCoverage(pool, level);
  if (!ready) throw new PlayError(409, 'coverage', `A full round needs more questions: ${missing.map((item) => `${item.category} ${item.have}/${item.need}`).join(', ')}. You can still test a batch.`);
  return createAttempt(player, { mode: 'draft', level, mark: passMark(level), requestId, questions: drawLevel(pool, level, ...await history(player, 'draft', level)) });
}

async function startPractice(player, { categories, requestId }) {
  const wanted = Array.isArray(categories) ? CATEGORIES.filter((name) => categories.includes(name)) : [];
  const stats = topicStats(await topicRows(player));
  const topics = wanted.length ? wanted : stats.weakest.length ? stats.weakest : stats.topics.filter((row) => row.attempted > row.correct).map((row) => row.category);
  const passed = await passedLevels(player);
  const top = player.persona === 'visitor' ? Math.min(unlockedLevel(passed), VISITOR_MAX_LEVEL) : unlockedLevel(passed);
  const pool = (await questionPool(player.bank)).filter((row) => row.level <= top && topics.includes(row.category));
  if (!pool.length) throw new PlayError(409, 'practice', 'There is nothing to practise here yet. Play a round first.');
  await owner("UPDATE kc_attempts SET status = 'interrupted', finished_at = NOW() WHERE player_id = $1 AND mode = 'practice' AND status = 'active' AND request_id <> $2", [player.id, requestId]);
  return createAttempt(player, { mode: 'practice', requestId, questions: choose(pool, PRACTICE_SIZE, ...await history(player, 'practice', null)) });
}

// ---- The Daily Unbox -------------------------------------------------------

// One fixed set per UK day. It changes only if one of its questions is
// withdrawn, and then only that question is swapped.
export async function dailySet(bank, day) {
  const pool = (await questionPool(bank)).filter((row) => row.level <= VISITOR_MAX_LEVEL);
  const byId = new Map(pool.map((row) => [row.question_id, row]));
  return transaction(async (q) => {
    await q("SELECT pg_advisory_xact_lock(hashtext('kc-daily-' || $1 || $2))", [bank, day]);
    const [saved] = await q('SELECT version_ids, question_ids FROM kc_daily_sets WHERE bank = $1 AND day = $2', [bank, day]);
    const open = new Set((await openQuestions(bank, saved?.question_ids || [])));
    if (saved && saved.question_ids.every((id) => open.has(id))) return versionsInOrder(saved.version_ids, q);
    const used = new Map((await q('SELECT question_id, MAX(day)::text AS day FROM kc_daily_sets, unnest(question_ids) AS question_id WHERE bank = $1 AND day < $2 GROUP BY question_id', [bank, day])).map((row) => [row.question_id, row.day]));
    const spare = shuffle(pool.filter((row) => !saved?.question_ids.includes(row.question_id))).sort((a, b) => (used.get(a.question_id) || '').localeCompare(used.get(b.question_id) || ''));
    const kept = (saved?.question_ids || []).map((id, index) => (open.has(id) ? { question_id: id, version_id: saved.version_ids[index] } : null));
    const set = [];
    const categories = new Set(kept.filter(Boolean).map((row) => byId.get(row.question_id)?.category));
    for (let index = 0; index < DAILY_SIZE; index += 1) {
      if (kept[index]) { set.push(kept[index]); continue; }
      // Five different topics where the pool allows it.
      const at = Math.max(0, spare.findIndex((row) => !categories.has(row.category) && (used.get(row.question_id) || '') === (used.get(spare[0].question_id) || '')));
      const [next] = spare.splice(at, 1);
      if (!next) return null;
      categories.add(next.category);
      set.push(next);
    }
    await q('INSERT INTO kc_daily_sets (bank, day, version_ids, question_ids) VALUES ($1, $2, $3, $4) ON CONFLICT (bank, day) DO UPDATE SET version_ids = EXCLUDED.version_ids, question_ids = EXCLUDED.question_ids',
      [bank, day, set.map((row) => row.version_id), set.map((row) => row.question_id)]);
    return versionsInOrder(set.map((row) => row.version_id), q);
  });
}
async function versionsInOrder(ids, query = owner) {
  const rows = await query('SELECT id AS version_id, question_id, category, level FROM kc_question_versions WHERE id = ANY($1::uuid[])', [ids]);
  const map = new Map(rows.map((row) => [row.version_id, row]));
  return ids.map((id) => map.get(id)).filter(Boolean);
}

// Questions that have not been withdrawn. A later edit does not withdraw a
// question; removing its row or taking away an approval does.
async function openQuestions(bank, ids) {
  if (!ids.length) return [];
  const rule = bank === 'draft' ? 'present' : 'present AND all_approved';
  return (await owner(`SELECT question_id FROM kc_questions WHERE bank = $1 AND question_id = ANY($2::text[]) AND ${rule}`, [bank === 'demo' ? 'demo' : 'sheet', ids])).map((row) => row.question_id);
}

// ---- Friends ---------------------------------------------------------------

export async function createFriendLink(player, attemptId) {
  if (player.bank === 'draft') throw new PlayError(403, 'draft', 'Draft tests cannot be shared.');
  const { attempt, items } = await loadAttempt(player, attemptId);
  if (attempt.mode !== 'level' || attempt.status !== 'finished') throw new PlayError(409, 'friend', 'Finish a level round first, then challenge a friend to it.');
  const token = randomBytes(24).toString('base64url');
  const [link] = await asPlayer(player, (query) => query(`
    INSERT INTO kc_friend_links (token_hash, player_id, bank, level, version_ids, expires_at) VALUES ($1, $2, $3, $4, $5, NOW() + ($6 || ' days')::interval) RETURNING expires_at
  `, [hashToken(token), player.id, player.bank, attempt.level, items.map((item) => item.version_id), String(FRIEND_LINK_DAYS)]));
  return { token, expiresAt: link.expires_at };
}
export async function openFriendLink(token) {
  const gone = new PlayError(404, 'friend', 'This challenge link has expired or is not available.');
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(token)) throw gone;
  const [link] = await owner('SELECT id, bank, level, version_ids, expires_at FROM kc_friend_links WHERE token_hash = $1 AND expires_at > NOW()', [hashToken(token)]);
  if (!link) throw gone;
  return link;
}
export function checkFriendAccess(player, link, passed) { checkAccess(player, link.level, passed); }
async function linkQuestions(link) {
  const questions = await versionsInOrder(link.version_ids);
  const open = await openQuestions(link.bank, questions.map((row) => row.question_id));
  if (open.length !== questions.length) throw new PlayError(410, 'friend', 'A question in this challenge has been withdrawn, so the link has closed. Ask your friend for a new one.');
  return questions;
}
export async function friendInfo(player, link) {
  checkFriendAccess(player, link, await passedLevels(player));
  return { level: link.level, levelName: levelName(link.level), total: link.version_ids.length, expiresAt: link.expires_at };
}

// ---- Playing ---------------------------------------------------------------

async function loadAttempt(player, id) {
  const found = await asPlayer(player, async (query) => {
    const [attempt] = await query('SELECT *, daily_date::text AS daily_date FROM kc_attempts WHERE id = $1', [id]);
    return attempt ? { attempt, items: await query('SELECT * FROM kc_attempt_items WHERE attempt_id = $1 ORDER BY position', [id]) } : null;
  });
  if (!found) throw new PlayError(404, 'round', 'That round could not be found.');
  const versions = new Map((await owner('SELECT id, question_id, level, category, content, answer_key FROM kc_question_versions WHERE id = ANY($1::uuid[])', [found.items.map((item) => item.version_id)])).map((row) => [row.id, row]));
  return { ...found, versions };
}

// A withdrawn question is never shown again. An unanswered one is swapped for
// another from the same level and topic; if there is none, the round stops
// and nothing already earned is affected.
async function replaceWithdrawn(player, loaded) {
  const { attempt, items, versions } = loaded;
  const current = items.find((item) => !item.choice);
  if (attempt.status !== 'active' || !current) return loaded;
  if ((await openQuestions(player.bank, [current.question_id])).length) return loaded;
  const used = new Set(items.map((item) => item.question_id));
  let options;
  if (attempt.mode === 'daily') options = ((await dailySet(player.bank, attempt.daily_date)) || []).filter((row) => !used.has(row.question_id));
  else options = shuffle((await questionPool(player.bank)).filter((row) => row.category === current.category && row.level === versions.get(current.version_id).level && !used.has(row.question_id)));
  const [next] = options;
  await asPlayer(player, (query) => (next
    ? query('UPDATE kc_attempt_items SET version_id = $3, question_id = $4, category = $5 WHERE attempt_id = $1 AND position = $2 AND choice IS NULL AND question_id = $6', [attempt.id, current.position, next.version_id, next.question_id, next.category, current.question_id])
    : query("UPDATE kc_attempts SET status = 'interrupted', finished_at = NOW() WHERE id = $1 AND status = 'active'", [attempt.id])));
  return { ...await loadAttempt(player, attempt.id), replaced: Boolean(next) };
}

// Design instructions for particular questions, by ID.
const treatments = { 'UBT-L01-Q090': { type: 'open_wrapper', asset: 'bar' } };

// What the browser gets before an answer: no key, no explanation, no links.
function publicQuestion(player, item, version) {
  const { question, options, visualType, assetKey, visualData } = version.content;
  const demo = player.bank === 'demo';
  const treatment = demo ? null : treatments[version.question_id];
  const facts = visualData || null;
  // The demo bank names only the old plain drawings, so its pictures are
  // always matched from the wording.
  const product = chooseProduct({ assetKey: demo ? null : assetKey, question, visualType, facts });
  return {
    position: item.position, v: item.version_id, level: version.level, category: version.category, question, options,
    visual: treatment || { type: visualType || 'open_wrapper', ...product, facts },
    ...(player.bank === 'draft' ? { id: version.question_id } : {}),
  };
}
function reveal(item, version) {
  const { options, explanation, didYouKnow, evidenceType, sourceUrl, supportingUrl } = version.content;
  const links = [sourceUrl, supportingUrl].filter((url, index, all) => url && all.indexOf(url) === index).map((url) => ({ url, host: new URL(url).hostname.replace(/^www\./, '') }));
  return { position: item.position, choice: item.choice, correct: item.correct, key: version.answer_key, answer: options[version.answer_key], explanation, didYouKnow, evidenceType, links };
}
const attemptState = ({ attempt, items }) => ({
  id: attempt.id, mode: attempt.mode, level: attempt.level, levelName: attempt.level ? levelName(attempt.level) : null, batch: attempt.batch_id, total: attempt.total, passMark: attempt.pass_mark,
  status: attempt.status, answered: items.filter((item) => item.choice).length, marks: items.filter((item) => item.choice).map((item) => item.correct),
  score: attempt.status === 'finished' ? attempt.score : null, passed: attempt.passed, draft: attempt.mode === 'draft',
});

export async function getRound(player, id) {
  const loaded = await replaceWithdrawn(player, await loadAttempt(player, id));
  const current = loaded.attempt.status === 'active' ? loaded.items.find((item) => !item.choice) : null;
  return { round: attemptState(loaded), question: current ? publicQuestion(player, current, loaded.versions.get(current.version_id)) : null, replaced: loaded.replaced || undefined };
}

export async function answer(player, { id, position, v, choice }) {
  if (!['A', 'B', 'C', 'D'].includes(choice)) throw new PlayError(422, 'choice', 'Choose A, B, C or D.');
  const loaded = await replaceWithdrawn(player, await loadAttempt(player, id));
  const target = loaded.items.find((item) => item.position === position);
  if (!target) throw new PlayError(422, 'position', 'That question is not in this round.');
  const result = (state) => {
    const item = state.items.find((row) => row.position === position);
    return { round: attemptState(state), reveal: reveal(item, state.versions.get(item.version_id)) };
  };
  // A repeated tap gets the answer that was recorded first.
  if (target.choice) return result(loaded);
  if (loaded.attempt.status !== 'active') throw new PlayError(409, 'interrupted', 'A question in this round was withdrawn and there was no replacement, so the round has stopped. Everything you had earned is safe.');
  if (target.version_id !== v) throw new PlayError(409, 'replaced', 'That question has been withdrawn, so here is a different one.');
  const version = loaded.versions.get(target.version_id);
  await asPlayer(player, async (query) => {
    const [attempt] = await query('SELECT * FROM kc_attempts WHERE id = $1 FOR UPDATE', [id]);
    const [first] = await query('SELECT position, version_id FROM kc_attempt_items WHERE attempt_id = $1 AND choice IS NULL ORDER BY position LIMIT 1', [id]);
    if (attempt.status !== 'active' || !first || first.position > position) return;
    if (first.position < position) throw new PlayError(409, 'order', 'Please answer the questions in order.');
    await query('UPDATE kc_attempt_items SET choice = $3, correct = $4, answered_at = NOW() WHERE attempt_id = $1 AND position = $2 AND choice IS NULL AND version_id = $5', [id, position, choice, choice === version.answer_key, v]);
    const [tally] = await query('SELECT COUNT(*) FILTER (WHERE choice IS NULL)::int AS open, COUNT(*) FILTER (WHERE correct)::int AS score FROM kc_attempt_items WHERE attempt_id = $1', [id]);
    if (tally.open) return;
    const passed = attempt.pass_mark === null ? null : tally.score >= attempt.pass_mark;
    let firstPass = false;
    if (attempt.mode === 'level' && passed) {
      const [row] = await query('INSERT INTO kc_progress (player_id, level, best_score) VALUES ($1, $2, $3) ON CONFLICT (player_id, level) DO NOTHING RETURNING level', [player.id, attempt.level, tally.score]);
      firstPass = Boolean(row);
      if (!row) await query('UPDATE kc_progress SET best_score = GREATEST(best_score, $3) WHERE player_id = $1 AND level = $2', [player.id, attempt.level, tally.score]);
    }
    await query("UPDATE kc_attempts SET status = 'finished', score = $2, passed = $3, first_pass = $4, finished_at = NOW() WHERE id = $1", [id, tally.score, passed, firstPass]);
  });
  return result(await loadAttempt(player, id));
}

export async function reviewRound(player, id) {
  const { attempt, items, versions } = await loadAttempt(player, id);
  if (attempt.status !== 'finished') throw new PlayError(409, 'unfinished', 'Finish the round to review your answers.');
  return {
    round: attemptState({ attempt, items }),
    items: items.map((item) => { const version = versions.get(item.version_id); return { ...reveal(item, version), category: version.category, question: version.content.question, options: version.content.options }; }),
  };
}

// ---- Results ---------------------------------------------------------------

const topicRows = (player) => owner(`
  SELECT i.category, COUNT(*)::int AS attempted, COUNT(*) FILTER (WHERE i.correct)::int AS correct
  FROM kc_attempt_items i JOIN kc_attempts a ON a.id = i.attempt_id WHERE a.player_id = $1 AND i.choice IS NOT NULL AND a.mode <> 'draft' GROUP BY i.category
`, [player.id]);

// Strong and weak topics, only where there are enough answers to say so, and
// with every tied topic named.
export function topicStats(rows) {
  const found = new Map(rows.map((row) => [row.category, row]));
  const topics = CATEGORIES.map((category) => {
    const { attempted = 0, correct = 0 } = found.get(category) || {};
    return { category, attempted, correct, accuracy: attempted ? Math.round((correct / attempted) * 100) : null, enough: attempted >= MIN_TOPIC_ANSWERS };
  });
  const rate = (row) => row.correct / row.attempted;
  const enough = topics.filter((row) => row.enough);
  const high = Math.max(...enough.map(rate));
  const low = Math.min(...enough.map(rate));
  const comparable = enough.length > 1 && high > low;
  return {
    topics, strongest: comparable ? enough.filter((row) => rate(row) === high).map((row) => row.category) : [],
    weakest: enough.length && low < 1 && (comparable || enough.length === 1) ? enough.filter((row) => rate(row) === low).map((row) => row.category) : [],
  };
}

export async function receipt(player, id) {
  const { attempt, items, versions } = await loadAttempt(player, id);
  if (attempt.status !== 'finished') throw new PlayError(409, 'unfinished', 'Finish the round to print your receipt.');
  const pool = attempt.mode === 'level' && attempt.level < FINAL_LEVEL ? await questionPool(player.bank) : [];
  return buildReceipt({
    attempt, answers: items.map((item) => ({ ...item, content: versions.get(item.version_id).content })), stats: topicStats(await topicRows(player)),
    visitor: player.persona === 'visitor', nextReady: attempt.level < FINAL_LEVEL && levelCoverage(pool, attempt.level + 1).ready, demo: player.bank === 'demo',
  });
}

export async function summary(player, { showGaps = false, now = new Date() } = {}) {
  const [pool, progress, attempts, rows, [certificate]] = await Promise.all([
    questionPool(player.bank), owner('SELECT level, passed_at, best_score FROM kc_progress WHERE player_id = $1', [player.id]),
    owner(`
      SELECT a.id, a.mode, a.level, a.total, a.score, a.passed, a.status, a.started_at, a.finished_at, a.daily_date::text AS daily_date, COUNT(i.choice)::int AS answered
      FROM kc_attempts a JOIN kc_attempt_items i ON i.attempt_id = a.id WHERE a.player_id = $1 GROUP BY a.id ORDER BY a.started_at DESC
    `, [player.id]),
    topicRows(player), owner('SELECT number, display_name, completed_at, sample FROM kc_certificates WHERE player_id = $1', [player.id]),
  ]);
  const passed = new Map(progress.map((row) => [row.level, row]));
  const unlocked = unlockedLevel(passed);
  const day = ukDay(now);
  const levels = LEVELS.map(({ level, name }) => {
    const cover = levelCoverage(pool, level);
    const active = attempts.find((row) => row.mode === 'level' && row.level === level && row.status === 'active');
    const scores = attempts.filter((row) => row.mode === 'level' && row.level === level && row.status === 'finished').map((row) => row.score);
    const needsAccount = player.persona === 'visitor' && level > VISITOR_MAX_LEVEL;
    const state = passed.has(level) ? 'completed' : active && !needsAccount ? 'in_progress' : !cover.ready ? 'coming_soon' : level > unlocked || needsAccount ? 'locked' : 'ready';
    return {
      level, name, state, size: roundSize(level), passMark: passMark(level), playable: cover.ready && level <= unlocked && !needsAccount, needsAccount: needsAccount && level === unlocked && cover.ready,
      passedAt: passed.get(level)?.passed_at || null, best: scores.length ? Math.max(...scores) : null, attempts: scores.length,
      active: active ? { id: active.id, answered: active.answered, total: active.total } : null, ...(showGaps ? { available: cover.total, missing: cover.missing } : {}),
    };
  });
  const complete = LEVELS.every(({ level }) => passed.has(level));
  const daily = attempts.find((row) => row.mode === 'daily' && row.daily_date === day);
  const visitorPool = pool.filter((row) => row.level <= VISITOR_MAX_LEVEL).length;
  return {
    bank: player.bank, view: player.persona, currentLevel: Math.min(unlocked, player.persona === 'visitor' ? VISITOR_MAX_LEVEL : FINAL_LEVEL), levels, questionsAvailable: pool.length, complete,
    needsAccount: player.persona === 'visitor' && passed.has(1) && passed.has(2), started: attempts.length > 0,
    daily: { day, available: visitorPool >= DAILY_SIZE || Boolean(daily), id: daily?.id || null, status: daily?.status || null, score: daily?.score ?? null, answered: daily?.answered || 0, total: DAILY_SIZE },
    practice: attempts.find((row) => row.mode === 'practice' && row.status === 'active')?.id || null,
    recent: attempts.filter((row) => row.status === 'finished').slice(0, 10).map((row) => ({ id: row.id, mode: row.mode, level: row.level, score: row.score, total: row.total, passed: row.passed, finishedAt: row.finished_at })),
    stats: topicStats(rows), certificate: certificate ? { number: certificate.number, name: certificate.display_name, completedAt: certificate.completed_at, sample: certificate.sample } : null,
  };
}

// ---- Keeping progress after registering ------------------------------------

// Moves what a visitor has genuinely earned to their member record. The
// visitor is identified by the server, so a browser cannot claim a level it
// has not passed. Running it again changes nothing.
export async function claimProgress(visitor, member) {
  if (!visitor || !member || visitor.persona !== 'visitor' || member.persona !== 'member' || visitor.bank !== member.bank || visitor.bank === 'draft') return { moved: 0 };
  return transaction(async (q) => {
    const [lock] = await q('SELECT id FROM kc_players WHERE id = $1 FOR UPDATE', [visitor.id]);
    if (!lock) return { moved: 0 };
    const moved = await q('SELECT level FROM kc_progress WHERE player_id = $1', [visitor.id]);
    await q(`
      INSERT INTO kc_progress (player_id, level, passed_at, best_score) SELECT $2, level, passed_at, best_score FROM kc_progress WHERE player_id = $1
      ON CONFLICT (player_id, level) DO UPDATE SET passed_at = LEAST(kc_progress.passed_at, EXCLUDED.passed_at), best_score = GREATEST(kc_progress.best_score, EXCLUDED.best_score)
    `, [visitor.id, member.id]);
    await q('UPDATE kc_friend_links SET player_id = $2 WHERE player_id = $1', [visitor.id, member.id]);
    await q(`
      UPDATE kc_attempts a SET player_id = $2 WHERE a.player_id = $1
        AND NOT EXISTS (SELECT 1 FROM kc_attempts b WHERE b.player_id = $2 AND (b.request_id = a.request_id OR (a.mode = 'daily' AND b.daily_date = a.daily_date) OR b.friend_link_id = a.friend_link_id
          OR (a.status = 'active' AND b.status = 'active' AND b.mode = a.mode AND b.level IS NOT DISTINCT FROM a.level)))
    `, [visitor.id, member.id]);
    await q('DELETE FROM kc_players WHERE id = $1', [visitor.id]);
    return { moved: moved.length };
  });
}

// ---- Certificate -----------------------------------------------------------

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const awardCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export const cleanName = (value) => String(value ?? '').normalize('NFC').replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim();

export async function issueCertificate(player, name, { sample = true } = {}) {
  if (player.bank === 'draft' || player.persona !== 'member') throw new PlayError(403, 'certificate', 'Certificates are for members who have completed the challenge.');
  const existing = await getCertificate(player);
  if (existing) return existing;
  const progress = await owner('SELECT level, passed_at FROM kc_progress WHERE player_id = $1', [player.id]);
  const levels = new Map(progress.map((row) => [row.level, row.passed_at]));
  if (!LEVELS.every(({ level }) => levels.has(level))) throw new PlayError(403, 'certificate', 'Pass all ten levels to unlock your certificate.');
  const display = cleanName(name);
  if (!display || display.length > 80) throw new PlayError(422, 'name', 'Enter the name to print, up to 80 characters.');
  const number = `${sample ? 'DEMO' : 'UBT-KC'}-${ukDay(new Date(levels.get(FINAL_LEVEL))).slice(0, 4)}-${awardCode()}`;
  await asPlayer(player, (query) => query('INSERT INTO kc_certificates (player_id, number, display_name, completed_at, sample) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (player_id) DO NOTHING', [player.id, number, display, levels.get(FINAL_LEVEL), sample]));
  return getCertificate(player);
}
export async function getCertificate(player) {
  const [row] = await asPlayer(player, (query) => query('SELECT number, display_name AS name, completed_at AS "completedAt", sample FROM kc_certificates WHERE player_id = $1', [player.id]));
  return row || null;
}
