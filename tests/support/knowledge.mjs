// Shared helpers for the Knowledge Challenge tests: a throwaway database and
// made-up sheet rows. Nothing here comes from the real question sheet.
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { TestDatabase } from './database.mjs';
import { CATEGORIES } from '../../utils/knowledge/config.mjs';

export const origin = 'https://deploy-preview-1--knowledge.test';
export const preview = { deploy: { context: 'deploy-preview', id: 'test', published: false } };
export const team = { sub: randomUUID(), email: 'owner@knowledge.test', name: 'Test Owner', roles: ['admin'] };
export const teammate = { sub: randomUUID(), email: 'admin@knowledge.test', name: 'Test Admin', roles: ['admin'] };
export const member = { sub: randomUUID(), email: 'member@knowledge.test', name: 'Test Member', roles: ['member'] };
export const roleOnly = { sub: randomUUID(), email: 'role-only@knowledge.test', name: 'Role Only', roles: ['admin'] };

export const signInAs = (user) => {
  globalThis.netlifyIdentityContext = user ? { user: { sub: user.sub, email: user.email, app_metadata: { roles: user.roles }, user_metadata: { full_name: user.name } } } : undefined;
};

export const HEADER = ['Question ID', 'Level', 'Category', 'Question', 'A', 'B', 'C', 'D', 'Key', 'Correct answer', 'Let’s Unbox It', 'Did you know?', 'Evidence type', 'Source URL', 'Supporting URL', 'Source check', 'Lee', 'Trisha', 'Status', 'Review notes', 'batch_id'];
const two = (value) => String(value).padStart(2, '0');
export const row = (level, number, { category = CATEGORIES[(number - 1) % 10], decision = 'Approved', ...over } = {}) => {
  const id = `UBT-L${two(level)}-Q${String(number).padStart(3, '0')}`;
  const cells = {
    id, level: String(level), category, question: `Fixture question ${id}?`, a: `${id} right`, b: `${id} wrong one`, c: `${id} wrong two`, d: `${id} wrong three`, key: 'A', answer: `${id} right`,
    explanation: `SECRET-EXPLANATION ${id}.`, fact: `Fixture fact ${id}.`, type: 'Guidance', source: 'https://www.food.gov.uk/', support: '', check: 'Checked', lee: decision, trisha: decision, status: decision,
    notes: 'PRIVATE-NOTE do not show', batch: `L${two(level)}-B${two(Math.floor((number - 1) / 25) + 1)}`, ...over,
  };
  return ['id', 'level', 'category', 'question', 'a', 'b', 'c', 'd', 'key', 'answer', 'explanation', 'fact', 'type', 'source', 'support', 'check', 'lee', 'trisha', 'status', 'notes', 'batch'].map((key) => cells[key]);
};
export const level = (number, size = 30, over = {}) => Array.from({ length: size }, (_, index) => row(number, index + 1, over));
export const sheet = (...rows) => [HEADER, ...rows.flat(1)];

export async function start() {
  const local = new TestDatabase();
  const url = await local.start();
  await local.applyMigrations(fileURLToPath(new URL('../../netlify/database/migrations', import.meta.url)));
  process.env.NETLIFY_DB_URL = url;
  delete process.env.NETLIFY_DATABASE_URL;
  delete process.env.KC_SHEET_ID;
  for (const name of ['KC_GOOGLE_OAUTH_CLIENT_ID', 'KC_GOOGLE_OAUTH_CLIENT_SECRET', 'KC_GOOGLE_OAUTH_REDIRECT_URI', 'KC_GOOGLE_TOKEN_KEY']) delete process.env[name];
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  for (const user of [team, teammate, member, roleOnly]) await client.query('INSERT INTO profiles (id, display_name, account_email, email_verified_at) VALUES ($1, $2, $3, NOW())', [user.sub, user.name, user.email]);
  await client.query("INSERT INTO member_admins (email, user_id, added_by, bound_at, role) VALUES ($1, $2, 'test', NOW(), 'owner'), ($3, $4, 'test', NOW(), 'admin')", [team.email, team.sub, teammate.email, teammate.sub]);
  const play = (await import('../../netlify/functions/knowledge-challenge.mjs')).default;
  const admin = (await import('../../netlify/functions/admin-knowledge-challenge.mjs')).default;
  const bank = await import('../../netlify/functions/_shared/knowledge/bank.mjs');
  const { sheetClient } = await import('../../netlify/functions/_shared/knowledge/google.mjs');
  return { local, client, play, admin, bank, sheetClient, stop: async () => { signInAs(null); await client.end(); await local.stop(); } };
}

// A browser: one identity (or none) with its own cookies.
export function browser(env, user = null, defaults = {}) {
  let cookie = '';
  const send = async (handler, method, path, body, context = preview, headers = {}) => {
    signInAs(user);
    const response = await handler(new Request(`${origin}${path}`, { method, headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }), context);
    const set = response.headers.get('set-cookie');
    if (set) [cookie] = set.split(';');
    const bytes = Buffer.from(await response.arrayBuffer());
    const text = bytes.toString('utf8');
    let json = null;
    try { json = JSON.parse(text); } catch { /* a PDF or empty */ }
    return { status: response.status, body: json, text, bytes, headers: response.headers };
  };
  const api = {
    get: (action, params = {}, context) => send(env.play, 'GET', `/api/knowledge-challenge/${action}?${new URLSearchParams({ ...defaults, ...params })}`, null, context),
    post: (action, body = {}, context, headers) => send(env.play, 'POST', `/api/knowledge-challenge/${action}`, { ...defaults, requestId: randomUUID(), ...body }, context, headers),
    admin: (method = 'GET', body = null, context = preview) => send(env.admin, method, '/api/admin/knowledge-challenge', body, context),
    cookie: () => cookie,
    // Plays to the end with a chosen number of correct answers.
    async finish(started, right, view = {}, { everyQuestion = false } = {}) {
      let state = started.body;
      const { id } = state.round;
      // The local test database is slow per query, so all but the last three
      // answers are filled in directly unless a test wants to play every one.
      if (!everyQuestion && state.round.total > 4 && !state.round.answered) {
        await env.client.query(`UPDATE kc_attempt_items i SET choice = CASE WHEN i.position <= $2 THEN v.answer_key ELSE CASE v.answer_key WHEN 'A' THEN 'B' ELSE 'A' END END, correct = i.position <= $2, answered_at = NOW()
          FROM kc_question_versions v WHERE v.id = i.version_id AND i.attempt_id = $1 AND i.position <= $3 AND i.choice IS NULL`, [id, right - 2, state.round.total - 3]);
        state = (await api.get('round', { ...view, id })).body;
      }
      for (let done = state.round.answered; state.question; done += 1) {
        const key = (await env.client.query('SELECT answer_key FROM kc_question_versions WHERE id = $1', [state.question.v])).rows[0].answer_key;
        const choice = state.round.marks.filter(Boolean).length < right ? key : 'ABCD'[('ABCD'.indexOf(key) + 1) % 4];
        const answered = await api.post('answer', { ...view, id, position: state.question.position, v: state.question.v, choice });
        if (answered.status !== 200) throw new Error(answered.text);
        state = (await api.get('round', { ...view, id })).body;
      }
      return state.round;
    },
    async playLevel(number, right, view = {}) { return api.finish(await api.post('start', { ...view, mode: 'level', level: number }), right, view); },
  };
  return api;
}
