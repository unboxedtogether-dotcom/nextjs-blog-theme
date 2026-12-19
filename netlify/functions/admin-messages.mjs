import { verifyRequestOrigin } from '@netlify/identity';
import { logAdminAccess, withMemberAccess } from './_shared/member-access.mjs';
import { json, requireAdmin } from './_shared/admin-guard.mjs';

const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

async function counts(query) {
  const [row] = await query(`
    SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'new')::int AS unread,
      COUNT(*) FILTER (WHERE status = 'new' AND topic = 'Practical support')::int AS support,
      COUNT(*) FILTER (WHERE status = 'new' AND topic <> 'Practical support')::int AS general
    FROM member_messages
  `);
  return row;
}

// Member contact messages for allowlisted admins: filtered, searchable and
// paged on the server, with counts that always cover every message.
export default async function adminMessages(request) {
  const { user, response } = await requireAdmin();
  if (response) return response;

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const status = ['new', 'read'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : null;
    const topic = url.searchParams.get('topic');
    const topicClause = topic === 'support' ? "m.topic = 'Practical support'" : topic === 'general' ? "m.topic <> 'Practical support'" : 'TRUE';
    const term = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const pattern = term ? `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
    const member = url.searchParams.get('member') || null;
    const size = Math.min(100, Math.max(10, Number(url.searchParams.get('pageSize')) || 25));
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const result = await withMemberAccess(user.id, async (query) => {
      await logAdminAccess(query, user.id, member, 'list_messages', null, null, [status, topic].filter(Boolean).join(', ') || null);
      const rows = await query(`
        SELECT m.id, m.user_id, m.topic, m.message, m.reply_email, m.status, m.created_at, p.display_name, COUNT(*) OVER () AS total_rows
        FROM member_messages m JOIN profiles p ON p.id = m.user_id
        WHERE ($1::text IS NULL OR m.status = $1) AND ${topicClause}
          AND ($2::text IS NULL OR p.display_name ILIKE $2 OR m.reply_email ILIKE $2 OR m.message ILIKE $2)
          AND ($3::text IS NULL OR m.user_id = $3)
        ORDER BY (m.status = 'new') DESC, m.created_at DESC
        LIMIT $4 OFFSET $5
      `, [status, pattern, member, size, (page - 1) * size]);
      return { rows, counts: await counts(query) };
    }, 'admin');
    const total = result.rows[0] ? Number(result.rows[0].total_rows) : 0;
    return json({
      messages: result.rows.map(({ total_rows: _ignored, ...row }) => row),
      counts: result.counts,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / size)),
    });
  }

  if (request.method !== 'PATCH') return json({ error: 'Method not allowed.' }, 405);
  try {
    verifyRequestOrigin(request);
  } catch {
    return json({ error: 'This request could not be accepted.' }, 403);
  }
  const body = await request.json().catch(() => ({}));
  if (!isUuid(body.id)) return json({ error: 'Choose a message.' }, 422);
  const status = body.status === 'new' ? 'new' : 'read';
  const result = await withMemberAccess(user.id, async (query) => {
    const rows = await query('UPDATE member_messages SET status = $2 WHERE id = $1::uuid RETURNING id, user_id', [body.id, status]);
    if (rows.length) await logAdminAccess(query, user.id, rows[0].user_id, status === 'read' ? 'mark_message_read' : 'mark_message_unread', 'member_message', body.id);
    return { updated: rows.length, counts: await counts(query) };
  }, 'admin');
  if (!result.updated) return json({ error: 'That message could not be found.' }, 404);
  return json({ ok: true, status, counts: result.counts });
}

export const config = { path: '/api/admin/messages' };
