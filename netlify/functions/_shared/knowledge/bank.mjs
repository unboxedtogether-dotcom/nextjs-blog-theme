import { createHash } from 'node:crypto';
import { getDatabase } from '@netlify/database';
import { CATEGORIES, LEVELS, perCategory } from '../../../../utils/knowledge/config.mjs';
import { HEADER_ROW, parseCsv, readSheet, SheetError } from './sheet.mjs';
import { sheetClient } from './google.mjs';
import { demoSheet } from './demo-bank.mjs';

// The private question bank: reading the sheet, deciding which questions may
// be used, and keeping the last good copy. All of it runs as the table owner
// and none of it is reachable without the checks in the two endpoints.

const db = getDatabase();
export const STALE_MINUTES = 5;
const query = async (text, params = []) => (await db.pool.query(text, params)).rows;

export async function transaction(work) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(async (text, params = []) => (await client.query(text, params)).rows);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// Replaces the current state of the bank in one transaction: either all of a
// sheet is applied or none of it. An older version of a question is kept for
// as long as a round refers to it.
export async function applySnapshot(bank, mode, values, fingerprint = null) {
  const rows = readSheet(values);
  if (!rows.length) throw new SheetError('EMPTY', `No questions were found from row ${HEADER_ROW + 1} down. The previous questions have been kept.`);
  const usable = rows.filter((row) => row.id && !row.errors.length);
  // One bad row is set aside on its own. Every row being bad means the sheet
  // itself is wrong, so a bank that works is not swapped for nothing.
  if (!usable.length && (await query('SELECT 1 FROM kc_questions WHERE bank = $1 AND present AND valid LIMIT 1', [bank])).length) {
    throw new SheetError('NONE_VALID', `None of the ${rows.length} rows passed the checks, so the previous questions have been kept. Check that the columns are in the right places.`);
  }
  return transaction(async (q) => {
    await q('SELECT 1 FROM kc_sync_state WHERE bank = $1 FOR UPDATE', [bank]);
    const before = new Map((await q('SELECT * FROM kc_questions WHERE bank = $1', [bank])).map((row) => [row.question_id, row]));
    await q(`
      INSERT INTO kc_question_versions (bank, question_id, content_hash, level, category, content, answer_key)
      SELECT $1, r.id, r.hash, r.level, r.category, r.content, r.key
      FROM jsonb_to_recordset($2::jsonb) AS r(id TEXT, hash TEXT, level INT, category TEXT, content JSONB, key TEXT)
      ON CONFLICT (bank, question_id, content_hash) DO NOTHING
    `, [bank, JSON.stringify(usable.map(({ id, hash, level, category, content, key }) => ({ id, hash, level, category, content, key })))]);
    const versions = new Map((await q('SELECT id, question_id, content_hash FROM kc_question_versions WHERE bank = $1', [bank])).map((row) => [`${row.question_id} ${row.content_hash}`, row.id]));

    const changes = { added: 0, revised: 0, withdrawn: 0, unchanged: 0 };
    const next = new Map();
    for (const row of rows) {
      if (!row.id || next.has(row.id)) continue;
      const old = before.get(row.id);
      const valid = !row.errors.length;
      // Approval belongs to one exact wording. If the wording changes while
      // all three decisions still say Approved, the row waits for someone to
      // confirm it. Seeing it leave Approved first counts as a fresh review.
      let approvedHash = old?.approved_hash || null;
      let needsReview = false;
      if (row.allApproved && !row.duplicate) {
        const changed = Boolean(old && old.seen_hash !== row.hash);
        const unconfirmed = Boolean(old?.all_approved && (changed || old.needs_review));
        if (approvedHash === row.hash) needsReview = false;
        else if (unconfirmed || (old && !old.present && approvedHash)) needsReview = true;
        else if (valid) approvedHash = row.hash;
      } else if (!row.allApproved) approvedHash = null;
      const eligible = valid && row.allApproved && !needsReview && approvedHash === row.hash;
      next.set(row.id, {
        id: row.id, version: versions.get(`${row.id} ${row.hash}`) || old?.version_id || null, row: row.rowNumber, level: row.level, category: row.category, batch: row.batchId,
        valid, approved: row.allApproved, decisions: row.decisions, seen: row.hash, approvedHash, needsReview, eligible,
      });
      if (!old || !old.present) changes.added += 1;
      else if (old.seen_hash !== row.hash) changes.revised += 1;
      else changes.unchanged += 1;
      if (old?.present && old.eligible && !eligible) changes.withdrawn += 1;
    }
    const gone = [...before.values()].filter((row) => row.present && !next.has(row.question_id));
    changes.withdrawn += gone.length;
    await q(`
      INSERT INTO kc_questions (bank, question_id, version_id, row_number, level, category, batch_id, present, valid, all_approved, decisions, seen_hash, approved_hash, needs_review, eligible, updated_at)
      SELECT $1, r.id, r.version, r.row, r.level, r.category, r.batch, TRUE, r.valid, r.approved, r.decisions, r.seen, r."approvedHash", r."needsReview", r.eligible, NOW()
      FROM jsonb_to_recordset($2::jsonb) AS r(id TEXT, version UUID, row INT, level INT, category TEXT, batch TEXT, valid BOOLEAN, approved BOOLEAN, decisions JSONB, seen TEXT, "approvedHash" TEXT, "needsReview" BOOLEAN, eligible BOOLEAN)
      ON CONFLICT (bank, question_id) DO UPDATE SET version_id = EXCLUDED.version_id, row_number = EXCLUDED.row_number, level = EXCLUDED.level, category = EXCLUDED.category,
        batch_id = EXCLUDED.batch_id, present = TRUE, valid = EXCLUDED.valid, all_approved = EXCLUDED.all_approved, decisions = EXCLUDED.decisions, seen_hash = EXCLUDED.seen_hash,
        approved_hash = EXCLUDED.approved_hash, needs_review = EXCLUDED.needs_review, eligible = EXCLUDED.eligible, updated_at = NOW()
    `, [bank, JSON.stringify([...next.values()])]);
    if (gone.length) await q('UPDATE kc_questions SET present = FALSE, eligible = FALSE, updated_at = NOW() WHERE bank = $1 AND question_id = ANY($2::text[])', [bank, gone.map((row) => row.question_id)]);

    const issues = rows.flatMap((row) => [
      ...row.errors.map((item) => ({ row: row.rowNumber, id: row.id, ...item, level: 'error' })),
      ...row.warnings.map((item) => ({ row: row.rowNumber, id: row.id, ...item, level: 'warning' })),
    ]);
    const report = {
      ...changes, rows: rows.length, valid: usable.length, invalid: rows.filter((row) => row.errors.length).length,
      withoutId: rows.filter((row) => !row.id).length, issues: issues.slice(0, 200), issueTotal: issues.length,
    };
    await q(`UPDATE kc_sync_state SET mode = $2, fingerprint = $3, report = $4, last_success_at = NOW(), last_attempt_at = NOW(), last_error = NULL, lease_until = NULL WHERE bank = $1`, [bank, mode, fingerprint, JSON.stringify(report)]);
    return report;
  });
}

export async function ensureDemoBank() {
  const values = demoSheet();
  const fingerprint = createHash('sha256').update(JSON.stringify(values)).digest('hex');
  const [state] = await query("SELECT fingerprint FROM kc_sync_state WHERE bank = 'demo'");
  if (state?.fingerprint !== fingerprint) await applySnapshot('demo', 'fictional', values, fingerprint);
}

// Where the sheet is. A server setting wins over one saved by an owner. The
// value itself is never returned to a browser or written to a log.
export async function sheetConfig() {
  const saved = Object.fromEntries((await query('SELECT key, value FROM kc_settings')).map((row) => [row.key, row.value]));
  const id = (process.env.KC_SHEET_ID ? sheetIdFrom(process.env.KC_SHEET_ID) : saved.sheet_id) || '';
  const google = await sheetClient.status();
  return {
    id, tab: (process.env.KC_SHEET_TAB || saved.sheet_tab || 'Sheet1').trim(), idSource: process.env.KC_SHEET_ID ? 'server' : saved.sheet_id ? 'owner' : null,
    credentials: google.state, google,
  };
}
export const isConnected = (config) => Boolean(config.id && config.credentials === 'ready');

export const sheetIdFrom = (value) => {
  const text = String(value || '').trim();
  const id = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,120})/.exec(text)?.[1] || (/^[A-Za-z0-9_-]{20,120}$/.test(text) ? text : null);
  return id;
};
export async function saveSheetConfig(userId, { id, tab }) {
  const save = (key, value) => query('INSERT INTO kc_settings (key, value, updated_by) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()', [key, value, userId]);
  if (id) await save('sheet_id', id);
  if (tab) await save('sheet_tab', tab);
}

// Reads the live sheet if it is due. Only one reader runs at a time; everyone
// else carries on with the last good copy. A failed read changes nothing.
export async function refreshSheet({ force = false } = {}) {
  const config = await sheetConfig();
  if (!isConnected(config)) return { ran: false, reason: 'not_connected' };
  const [lease] = await query(`
    UPDATE kc_sync_state SET lease_until = NOW() + INTERVAL '40 seconds', last_attempt_at = NOW()
    WHERE bank = 'sheet' AND (lease_until IS NULL OR lease_until < NOW())
      AND (last_attempt_at IS NULL OR last_attempt_at < NOW() - ($1 || ' seconds')::interval)
    RETURNING bank
  `, [String(force ? 10 : STALE_MINUTES * 60)]);
  if (!lease) {
    const [state] = await query("SELECT lease_until > NOW() AS busy FROM kc_sync_state WHERE bank = 'sheet'");
    return { ran: false, reason: state?.busy ? 'busy' : 'recent' };
  }
  try {
    const report = await applySnapshot('sheet', 'google', await sheetClient.read(config));
    return { ran: true, ok: true, report };
  } catch (error) {
    const message = error.name === 'SheetError' ? error.message : 'The sheet could not be read just now. The last good copy is still in use.';
    if (error.name !== 'SheetError') console.error('Knowledge sheet sync failed', /^[0-9A-Z]{5}$/.test(error?.code || '') ? error.code : 'SERVICE_ERROR');
    await query("UPDATE kc_sync_state SET last_error = $1, lease_until = NULL WHERE bank = 'sheet'", [message]);
    return { ran: true, ok: false, error: message };
  }
}

// A new connection is read straight away, whenever the last attempt was.
export async function readAfterConnecting() {
  await query("UPDATE kc_sync_state SET last_attempt_at = NULL, last_error = NULL WHERE bank = 'sheet'");
  return refreshSheet({ force: true });
}

// An owner-supplied copy of the same tab, for use until the live connection
// is ready. It goes through exactly the same checks.
export async function importCsv(text) {
  const [state] = await query("SELECT mode, last_success_at FROM kc_sync_state WHERE bank = 'sheet'");
  if (state?.mode === 'google' && isConnected(await sheetConfig())) throw new SheetError('LIVE', 'The live Google Sheet is connected, so an offline copy is not needed.');
  return applySnapshot('sheet', 'csv', parseCsv(text).slice(HEADER_ROW - 1));
}

export async function confirmRevision(userId, questionId, hash) {
  return transaction(async (q) => {
    const [row] = await q("SELECT * FROM kc_questions WHERE bank = 'sheet' AND question_id = $1 FOR UPDATE", [questionId]);
    if (!row?.present || !row.needs_review) return 'not_waiting';
    if (row.seen_hash !== hash) return 'changed';
    if (!row.valid || !row.all_approved) return 'not_approved';
    await q("UPDATE kc_questions SET approved_hash = seen_hash, needs_review = FALSE, eligible = TRUE, updated_at = NOW() WHERE bank = 'sheet' AND question_id = $1", [questionId]);
    await q('INSERT INTO kc_review_confirmations (question_id, content_hash, confirmed_by) VALUES ($1, $2, $3)', [questionId, hash, userId]);
    return 'confirmed';
  });
}

// Questions a round may draw from. Identifiers only, never the content.
export async function questionPool(bank) {
  const where = bank === 'draft' ? 'present AND valid' : 'eligible';
  return query(`SELECT question_id, version_id, level, category, batch_id, row_number FROM kc_questions WHERE bank = $1 AND version_id IS NOT NULL AND ${where} ORDER BY question_id`, [bank === 'demo' ? 'demo' : 'sheet']);
}

export function levelCoverage(pool, level) {
  const need = perCategory(level);
  const inLevel = pool.filter((row) => row.level === level);
  const counts = Object.fromEntries(CATEGORIES.map((category) => [category, inLevel.filter((row) => row.category === category).length]));
  const missing = CATEGORIES.filter((category) => counts[category] < need).map((category) => ({ category, have: counts[category], need }));
  return { total: inLevel.length, counts, missing, ready: !missing.length };
}

// Everything the sync panel shows. Row numbers, IDs and counts, no questions.
export async function bankStatus() {
  const [config, [state], rows] = await Promise.all([
    sheetConfig(), query("SELECT mode, last_success_at, last_attempt_at, last_error, report, lease_until > NOW() AS busy FROM kc_sync_state WHERE bank = 'sheet'"),
    query("SELECT question_id, row_number, level, category, batch_id, valid, all_approved, eligible, needs_review, seen_hash, decisions FROM kc_questions WHERE bank = 'sheet' AND present ORDER BY row_number"),
  ]);
  const connected = isConnected(config);
  const live = connected && state.mode === 'google' && Boolean(state.last_success_at);
  const status = config.credentials === 'reconnect' ? 'reconnect' : live && !state.last_error ? 'connected' : connected ? (state.last_error ? 'error' : 'ready_to_test') : 'not_connected';
  const byLevel = LEVELS.map(({ level, name }) => {
    const inLevel = rows.filter((row) => row.level === level);
    const tally = (list) => Object.fromEntries(CATEGORIES.map((category) => [category, list.filter((row) => row.category === category).length]));
    return {
      level, name, total: inLevel.length, valid: inLevel.filter((row) => row.valid).length, approved: inLevel.filter((row) => row.eligible).length, drafts: inLevel.filter((row) => !row.all_approved).length,
      categories: tally(inLevel), approvedCategories: tally(inLevel.filter((row) => row.eligible)), need: perCategory(level),
      batches: [...new Set(inLevel.map((row) => row.batch_id).filter(Boolean))].sort().map((batch) => ({ batch, total: inLevel.filter((row) => row.batch_id === batch).length, valid: inLevel.filter((row) => row.batch_id === batch && row.valid).length })),
    };
  });
  return {
    status, mode: state.mode, config: { sheetSaved: Boolean(config.id), sheetSource: config.idSource, tab: config.tab, google: config.google },
    lastSuccessAt: state.last_success_at, lastAttemptAt: state.last_attempt_at, lastError: state.last_error, busy: Boolean(state.busy),
    stale: live && Date.now() - new Date(state.last_success_at).getTime() > 30 * 60000,
    report: state.report, totals: {
      rows: rows.length, approved: rows.filter((row) => row.eligible).length, drafts: rows.filter((row) => !row.all_approved).length, invalid: rows.filter((row) => !row.valid).length, needsReview: rows.filter((row) => row.needs_review).length,
    },
    levels: byLevel, review: rows.filter((row) => row.needs_review).map((row) => ({ id: row.question_id, row: row.row_number, valid: row.valid, hash: row.seen_hash, decisions: row.decisions })),
  };
}
