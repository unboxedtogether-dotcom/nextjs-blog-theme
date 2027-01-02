import { createHash } from 'node:crypto';
import { ASSETS, CATEGORIES, VISUALS } from '../../../../utils/knowledge/config.mjs';

// Reads the rows of the question sheet. Every cell is untrusted text: it is
// length-checked, compared with known values and stored as plain text. Nothing
// in a cell is ever run, fetched or treated as an instruction. The contents of
// Review notes are never read past the header.

export const HEADER_ROW = 4;

const columns = {
  id: 'question id', level: 'level', category: 'category', question: 'question', a: 'a', b: 'b', c: 'c', d: 'd', key: 'key',
  answer: 'correct answer', explanation: "let's unbox it", didYouKnow: 'did you know?', evidenceType: 'evidence type', sourceUrl: 'source url',
  supportingUrl: 'supporting url', sourceCheck: 'source check', lee: 'lee', trisha: 'trisha', status: 'status', notes: 'review notes', batchId: 'batch_id',
};
// The sheet may title these columns with or without their column letter.
const aliases = { lee: ['q lee'], trisha: ['r trisha'], status: ['s status'], batchId: ['batch id', 'batchid'], didYouKnow: ['did you know'], explanation: ['lets unbox it'] };
const optional = { visualType: 'visual_type', assetKey: 'asset_key', shoppingTip: 'shopping_tip', visualData: 'visual_data' };

const tidy = (value) => String(value ?? '').replace(/\u00a0/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\r\n?/g, '\n').trim();
const headerKey = (value) => tidy(value).toLowerCase().replace(/[‘’ʼ`´]/g, "'").replace(/\s+/g, ' ');
const plain = (value) => tidy(value).replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
const same = (value) => plain(value).toLowerCase();

export class SheetError extends Error {
  constructor(code, message) { super(message); this.name = 'SheetError'; this.code = code; }
}

export function readHeaders(row) {
  const found = (row || []).map(headerKey);
  const map = {};
  const missing = [];
  for (const [field, name] of Object.entries(columns)) {
    const names = [name, ...(aliases[field] || [])];
    const at = found.map((value, index) => (names.includes(value) ? index : -1)).filter((index) => index >= 0);
    if (!at.length) missing.push(name);
    else if (at.length > 1) throw new SheetError('HEADERS', `The heading "${name}" appears more than once in row ${HEADER_ROW}.`);
    else [map[field]] = at;
  }
  if (missing.length) throw new SheetError('HEADERS', `Row ${HEADER_ROW} is missing these headings: ${missing.join(', ')}. Nothing was changed.`);
  for (const [field, name] of Object.entries(optional)) {
    const at = found.findIndex((value) => value.replace(/ /g, '_') === name);
    if (at >= 0) map[field] = at;
  }
  return map;
}

// Only ordinary public HTTPS pages can be offered as evidence links.
export function safeLink(value) {
  const text = tidy(value);
  if (!text || text.length > 600 || /\s/.test(text)) return null;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host) || /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(host)) return null;
  return url.href;
}

const decision = (value) => {
  const text = same(value);
  return { approved: 'approved', pending: 'pending', revise: 'revise', draft: 'draft', 'in review': 'in_review', '': 'blank' }[text] || 'unknown';
};
const blankLink = (value) => ['', '-', '–', '—', 'n/a', 'na', 'none'].includes(same(value));

// `Name: value | Name: value` from the optional visual_data column.
function visualFacts(value) {
  const facts = tidy(value).split('|').map((part) => part.trim()).filter(Boolean).slice(0, 8).map((part) => {
    const at = part.indexOf(':');
    return at > 0 ? [part.slice(0, at).trim().slice(0, 40), part.slice(at + 1).trim().slice(0, 160)] : ['', part.slice(0, 160)];
  });
  return facts.length ? facts : null;
}

const limits = { question: 1200, a: 500, b: 500, c: 500, d: 500, answer: 520, explanation: 4000, didYouKnow: 2500, evidenceType: 120, shoppingTip: 600 };
const labels = { question: 'Question', a: 'Option A', b: 'Option B', c: 'Option C', d: 'Option D', answer: 'Correct answer', explanation: 'Let’s Unbox It', didYouKnow: 'Did you know?', evidenceType: 'Evidence type', shoppingTip: 'shopping_tip' };

function readRow(cell, rowNumber) {
  const errors = [];
  const warnings = [];
  const fail = (field, message) => errors.push({ field, message });
  const rawId = cell('id');
  const idMatch = /^UBT-L(0[1-9]|10)-Q(\d{3})$/.exec(rawId);
  const id = idMatch ? rawId : null;
  if (!rawId) fail('Question ID', 'is blank');
  else if (!id) fail('Question ID', 'is not in the form UBT-L01-Q001');

  const level = /^(?:[1-9]|10)$/.test(cell('level')) ? Number(cell('level')) : null;
  if (!level) fail('Level', 'must be a whole number from 1 to 10');
  else if (idMatch && Number(idMatch[1]) !== level) fail('Level', 'does not match the Question ID');

  const batchMatch = /^L(0[1-9]|10)-B(\d{2})$/.exec(cell('batchId'));
  if (!batchMatch) fail('batch_id', 'is not in the form L01-B01');
  else if (level && Number(batchMatch[1]) !== level) fail('batch_id', 'does not match the Level');

  const category = CATEGORIES.find((name) => name.toLowerCase() === same(cell('category'))) || null;
  if (!category) fail('Category', cell('category') ? 'is not one of the ten categories' : 'is blank');

  for (const [field, max] of Object.entries(limits)) if (cell(field).length > max) fail(labels[field], `is longer than ${max} characters`);
  for (const field of ['question', 'explanation', 'answer']) if (!cell(field)) fail(labels[field], 'is blank');
  const options = { A: cell('a'), B: cell('b'), C: cell('c'), D: cell('d') };
  for (const [letter, text] of Object.entries(options)) if (!text) fail(`Option ${letter}`, 'is blank');
  const filled = Object.values(options).filter(Boolean).map(same);
  if (new Set(filled).size !== filled.length) fail('Options', 'two of the four choices are the same');

  const key = cell('key').toUpperCase();
  if (!/^[A-D]$/.test(key)) fail('Key', 'must be A, B, C or D');
  else if (cell('answer') && options[key]) {
    const given = same(cell('answer'));
    const withoutLetter = given.replace(new RegExp(`^${key.toLowerCase()}\\s*[).:–-]\\s*`), '');
    if (given !== same(options[key]) && withoutLetter !== same(options[key]) && given !== key.toLowerCase()) fail('Correct answer', 'does not match the option named by Key');
  }

  const sourceUrl = safeLink(cell('sourceUrl'));
  if (!sourceUrl) fail('Source URL', cell('sourceUrl') ? 'is not a single safe https:// address' : 'is blank');
  const supportingUrl = safeLink(cell('supportingUrl'));
  if (!supportingUrl && !blankLink(cell('supportingUrl'))) warnings.push({ field: 'Supporting URL', message: 'is not a single safe https:// address, so it is not shown' });

  const rawVisual = same(cell('visualType')).replace(/[\s-]/g, '_');
  const visualType = VISUALS[rawVisual] ? rawVisual : null;
  if (rawVisual && !visualType) warnings.push({ field: 'visual_type', message: 'is not a known design, so neutral artwork is used' });
  const rawAsset = same(cell('assetKey'));
  const assetKey = ASSETS.includes(rawAsset) ? rawAsset : null;
  if (rawAsset && !assetKey) warnings.push({ field: 'asset_key', message: 'is not a known drawing, so neutral artwork is used' });

  const content = {
    question: cell('question'), options, explanation: cell('explanation'), didYouKnow: cell('didYouKnow') || null, evidenceType: cell('evidenceType') || null,
    sourceUrl, supportingUrl, visualType, assetKey, visualData: visualFacts(cell('visualData')), shoppingTip: cell('shoppingTip') || null,
  };
  const decisions = { lee: decision(cell('lee')), trisha: decision(cell('trisha')), status: decision(cell('status')) };
  // Covers the raw cells as well, so an edit that makes a row invalid still
  // counts as a change of content.
  const hash = createHash('sha256').update(JSON.stringify([level, category, key, plain(cell('answer')), content, tidy(cell('sourceUrl')), tidy(cell('supportingUrl'))])).digest('hex');
  return {
    rowNumber, id, level, category, batchId: batchMatch ? cell('batchId') : null, key, content, decisions, hash,
    allApproved: Object.values(decisions).every((value) => value === 'approved'), errors, warnings,
  };
}

// `values` starts at the header row. Returns every non-empty row, checked.
export function readSheet(values) {
  const map = readHeaders(values[0]);
  const rows = [];
  values.slice(1).forEach((cells, index) => {
    // A row with nothing in the question columns is an empty row, even if a
    // review drop-down was copied down the page.
    const content = ['id', 'question', 'a', 'b', 'c', 'd', 'answer', 'explanation'].some((field) => tidy(cells?.[map[field]]));
    if (!content) return;
    rows.push(readRow((field) => (map[field] === undefined ? '' : tidy(cells[map[field]])), HEADER_ROW + 1 + index));
  });
  const seen = new Map();
  for (const row of rows) if (row.id) seen.set(row.id, [...(seen.get(row.id) || []), row]);
  for (const [, matches] of seen) {
    if (matches.length < 2) continue;
    for (const row of matches) {
      const others = matches.filter((other) => other !== row).map((other) => other.rowNumber);
      row.errors.push({ field: 'Question ID', message: `is also used on row ${others.join(', ')}, so neither row can be used` });
      row.duplicate = true;
    }
  }
  return rows;
}

// Standard CSV: quoted fields may contain commas, quotes and line breaks.
export function parseCsv(text) {
  const source = text.replace(/^\ufeff/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let wasQuoted = false;
  const endField = () => { row.push(field); field = ''; wasQuoted = false; };
  const endRow = () => { endField(); rows.push(row); row = []; };
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
    } else if (char === '"' && field === '' && !wasQuoted) { quoted = true; wasQuoted = true; }
    else if (char === ',') endField();
    else if (char === '\n') endRow();
    else if (char === '\r') { if (source[i + 1] !== '\n') endRow(); }
    else field += char;
  }
  if (quoted) throw new SheetError('CSV', 'The file ends in the middle of a quoted cell, so it may be incomplete. Download it again.');
  if (field || row.length) endRow();
  return rows;
}
