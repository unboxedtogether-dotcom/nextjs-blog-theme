import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { getDatabase } from '@netlify/database';
import { authoriseAdmin, logAdminAccess, notAllowlistedMessage, withMemberAccess } from './_shared/member-access.mjs';

const db = getDatabase();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Log actions that change something, as opposed to views, searches and lists.
const changeActions = [
  'add_private_note', 'mark_message_read', 'allowlist_add', 'allowlist_remove', 'allowlist_role', 'allowlist_confirm', 'set_member_type', 'send_reminder',
  'moderate_review', 'delete_review', 'erase_prospect', 'prospect_support_status', 'prospect_withdraw_permission', 'export_member_report', 'export_prospects', 'retry_email',
  'mark_message_unread', 'challenge_testimonial_status', 'challenge_export_aggregate',
];

async function listEntries(userId) {
  const rows = await db.sql`SELECT email, user_id, role, added_by, added_at, bound_at, owner_confirmation_required FROM member_admins ORDER BY added_at, email`;
  return rows.map(({ user_id: boundUserId, ...row }) => ({ ...row, bound: Boolean(boundUserId), isYou: boundUserId === userId }));
}

// Database admin allowlist and the admin access log. The allowlist table is
// unreachable through the restricted role, so it is read and changed here as
// the table owner, only after the caller is confirmed as an allowlisted admin.
export default async function adminAccess(request) {
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to continue.' }, { status: 401 });
  const callerRole = await authoriseAdmin(user);
  if (!callerRole) return Response.json({ error: (user.roles || []).includes('admin') ? notAllowlistedMessage : 'You do not have access to this area.' }, { status: 403 });

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const changesOnly = url.searchParams.get('filter') === 'changes';
    const size = Math.min(100, Math.max(10, Number(url.searchParams.get('pageSize')) || 50));
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('from') || '') ? url.searchParams.get('from') : null;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('to') || '') ? url.searchParams.get('to') : null;
    const term = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const pattern = term ? `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;

    // Products, payments and settings changes are recorded in their own audit table.
    if (url.searchParams.get('log') === 'commerce') {
      const rows = await db.sql`
        SELECT a.id, a.actor, a.action, a.resource, a.detail, a.created_at, p.display_name AS actor_name, COUNT(*) OVER () AS total_rows
        FROM education_audit a LEFT JOIN profiles p ON p.id = a.actor
        WHERE (${from}::date IS NULL OR a.created_at >= ${from}::date) AND (${to}::date IS NULL OR a.created_at < ${to}::date + 1)
          AND (${pattern}::text IS NULL OR a.action ILIKE ${pattern} OR a.resource ILIKE ${pattern} OR p.display_name ILIKE ${pattern})
        ORDER BY a.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}
      `;
      const total = rows[0] ? Number(rows[0].total_rows) : 0;
      await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, 'view_access_log', null, null, 'commerce'), 'admin');
      return Response.json({ log: rows.map(({ total_rows: _ignored, ...row }) => row), total, page, pages: Math.max(1, Math.ceil(total / size)), role: callerRole }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const result = await withMemberAccess(user.id, async (query) => {
      await logAdminAccess(query, user.id, null, 'view_access_log');
      return query(`
        SELECT l.id, l.admin_user_id, l.member_user_id, l.action, l.resource_type, l.detail, l.accessed_at,
          a.display_name AS admin_name, m.display_name AS member_name, COUNT(*) OVER () AS total_rows
        FROM questionnaire_admin_access_log l
        LEFT JOIN profiles a ON a.id = l.admin_user_id
        LEFT JOIN profiles m ON m.id = l.member_user_id
        WHERE (NOT $1 OR l.action = ANY($2::text[]))
          AND ($3::date IS NULL OR l.accessed_at >= $3::date) AND ($4::date IS NULL OR l.accessed_at < $4::date + 1)
          AND ($5::text IS NULL OR a.display_name ILIKE $5 OR m.display_name ILIKE $5 OR l.action ILIKE $5)
        ORDER BY l.accessed_at DESC LIMIT $6 OFFSET $7
      `, [changesOnly, changeActions, from, to, pattern, size, (page - 1) * size]);
    }, 'admin');
    const total = result[0] ? Number(result[0].total_rows) : 0;
    return Response.json({
      entries: await listEntries(user.id),
      log: result.map(({ total_rows: _ignored, ...row }) => row),
      total, page, pages: Math.max(1, Math.ceil(total / size)),
      role: callerRole,
    }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (!['POST', 'PATCH', 'DELETE'].includes(request.method)) return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  verifyRequestOrigin(request);
  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!emailPattern.test(email) || email.length > 254) return Response.json({ error: 'Please enter a valid email address.' }, { status: 422 });

  if (request.method === 'PATCH') {
    // Only owners can make someone an owner or change an owner back to admin.
    if (callerRole !== 'owner') return Response.json({ error: 'Only owners can change admin and owner roles.' }, { status: 403 });
    if (body.confirmed === true) {
      const held = (await listEntries(user.id)).find((item) => item.email === email);
      if (!held) return Response.json({ error: 'That email is not on the allowlist.' }, { status: 404 });
      if (held.isYou) return Response.json({ error: 'You cannot confirm your own entry. Ask another owner.' }, { status: 409 });
      await db.sql`UPDATE member_admins SET owner_confirmation_required = FALSE WHERE email = ${email}`;
      await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, 'allowlist_confirm', 'member_admins', null, email), 'admin');
      return Response.json({ entries: await listEntries(user.id) });
    }
    if (!['admin', 'owner'].includes(body.role)) return Response.json({ error: 'Please choose Admin or Owner.' }, { status: 422 });
    const entry = (await listEntries(user.id)).find((item) => item.email === email);
    if (!entry) return Response.json({ error: 'That email is not on the allowlist.' }, { status: 404 });
    if (entry.isYou) return Response.json({ error: 'You cannot change your own role. Ask another owner.' }, { status: 409 });
    const owners = (await listEntries(user.id)).filter((item) => item.role === 'owner');
    if (entry.role === 'owner' && body.role !== 'owner' && owners.length <= 1) return Response.json({ error: 'The team must always have at least one owner.' }, { status: 409 });
    await db.sql`UPDATE member_admins SET role = ${body.role} WHERE email = ${email}`;
    await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, 'allowlist_role', 'member_admins', null, `${email} → ${body.role}`), 'admin');
    return Response.json({ entries: await listEntries(user.id) });
  }

  if (request.method === 'POST') {
    await db.sql`INSERT INTO member_admins (email, added_by) VALUES (${email}, ${user.id}) ON CONFLICT (email) DO NOTHING`;
  } else {
    const entries = await listEntries(user.id);
    const entry = entries.find((item) => item.email === email);
    if (!entry) return Response.json({ error: 'That email is not on the allowlist.' }, { status: 404 });
    if (entry.isYou) return Response.json({ error: 'You cannot remove your own admin access. Ask another authorised admin.' }, { status: 409 });
    if (entry.role === 'owner' && callerRole !== 'owner') return Response.json({ error: 'Only owners can remove an owner.' }, { status: 403 });
    if (entry.role === 'owner' && entries.filter((item) => item.role === 'owner').length <= 1) return Response.json({ error: 'The team must always have at least one owner.' }, { status: 409 });
    await db.sql`DELETE FROM member_admins WHERE email = ${email}`;
  }
  await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, request.method === 'POST' ? 'allowlist_add' : 'allowlist_remove', 'member_admins', null, email), 'admin');
  return Response.json({ entries: await listEntries(user.id) });
}

export const config = { path: '/api/admin/access' };
