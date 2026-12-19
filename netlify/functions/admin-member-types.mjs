import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { getDatabase } from '@netlify/database';
import { authoriseAdmin, logAdminAccess, notAllowlistedMessage, withMemberAccess } from './_shared/member-access.mjs';
import { assignableMemberTypes, resolveMemberType } from '../../utils/member-types.mjs';

const db = getDatabase();
const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

const live = () => process.env.CONTEXT === 'production';

// One page of members with their manual profile label and, separately, what
// Stripe actually says about their subscription. The label never grants or
// removes paid access: paid access comes only from Stripe subscriptions.
// Owner-only tables (admin allowlist, subscriptions) are read outside the
// restricted-role transaction; member details are read inside it.
async function listMembers(userId, { q = '', type = '', page = 1, pageSize = 50 } = {}, log = null) {
  const term = String(q).trim().slice(0, 100);
  const pattern = term ? `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
  const size = Math.min(100, Math.max(10, Number(pageSize) || 50));
  const current = Math.max(1, Number(page) || 1);
  const admins = await db.sql`SELECT user_id, role FROM member_admins WHERE user_id IS NOT NULL`;
  const adminRoles = new Map(admins.map((row) => [row.user_id, row.role]));
  const adminIds = [...adminRoles.keys()];
  const typeClause = {
    free: "NOT p.is_moderator AND p.membership_tier <> 'subscribed' AND NOT (p.id = ANY($4::text[]))",
    subscribed: "NOT p.is_moderator AND p.membership_tier = 'subscribed' AND NOT (p.id = ANY($4::text[]))",
    moderator: 'p.is_moderator AND NOT (p.id = ANY($4::text[]))',
    admin: 'p.id = ANY($4::text[])',
  }[type] || 'TRUE OR $4::text[] IS NULL';
  const members = await withMemberAccess(userId, async (query) => {
    if (log) await log(query);
    return query(`
    SELECT p.id, p.display_name, COALESCE(p.account_email, w.answers->>'email') AS email, p.membership_tier, p.is_moderator, p.created_at,
      COUNT(*) OVER () AS total_rows
    FROM profiles p LEFT JOIN member_welcome_details w ON w.user_id = p.id
    WHERE ($1::text IS NULL OR p.display_name ILIKE $1 OR p.account_email ILIKE $1) AND (${typeClause})
    ORDER BY p.display_name, p.created_at
    LIMIT $2 OFFSET $3
  `, [pattern, size, (current - 1) * size, adminIds]);
  }, 'admin');
  const ids = members.map((row) => row.id);
  const subscriptions = await db.sql`
    SELECT DISTINCT ON (s.user_id) s.user_id, s.status, s.cancel_at_period_end, mp.name AS plan
    FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug = s.plan
    WHERE s.user_id = ANY(${ids}::text[]) AND s.livemode = ${live()} AND s.status <> 'pending'
    ORDER BY s.user_id, (s.status IN ('active', 'trialing', 'past_due')) DESC, s.created_at DESC
  `;
  const bySub = new Map(subscriptions.map((row) => [row.user_id, row]));
  const counts = await db.sql`
    SELECT COUNT(*) FILTER (WHERE NOT is_moderator AND membership_tier <> 'subscribed' AND NOT (id = ANY(${adminIds}::text[])))::int AS free,
      COUNT(*) FILTER (WHERE NOT is_moderator AND membership_tier = 'subscribed' AND NOT (id = ANY(${adminIds}::text[])))::int AS subscribed,
      COUNT(*) FILTER (WHERE is_moderator AND NOT (id = ANY(${adminIds}::text[])))::int AS moderator,
      COUNT(*) FILTER (WHERE id = ANY(${adminIds}::text[]))::int AS admin
    FROM profiles
  `;
  const [paid] = await db.sql`SELECT COUNT(DISTINCT user_id)::int AS n FROM membership_subscriptions WHERE livemode = ${live()} AND status IN ('active', 'trialing', 'past_due')`;
  const total = members[0] ? Number(members[0].total_rows) : 0;
  return {
    members: members.map(({ membership_tier: membershipTier, is_moderator: isModerator, total_rows: _ignored, ...row }) => {
      const subscription = bySub.get(row.id) || null;
      return {
        ...row,
        memberType: resolveMemberType({ membershipTier, isModerator, adminRole: adminRoles.get(row.id) || null }),
        managedByAllowlist: adminRoles.has(row.id),
        subscription: subscription ? { status: subscription.status, plan: subscription.plan, cancelling: subscription.cancel_at_period_end, paid: ['active', 'trialing', 'past_due'].includes(subscription.status) } : null,
      };
    }),
    counts: { ...counts[0], paidSubscriptions: paid.n },
    total,
    page: current,
    pages: Math.max(1, Math.ceil(total / size)),
  };
}

// Member type assignment for allowlisted administrators. Free, Subscribed and
// Moderator are set here; Admin and Owner come from the admin allowlist.
export default async function adminMemberTypes(request) {
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to continue.' }, { status: 401 });
  if (!(await authoriseAdmin(user))) return Response.json({ error: (user.roles || []).includes('admin') ? notAllowlistedMessage : 'You do not have access to this area.' }, { status: 403 });

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const params = Object.fromEntries(['q', 'type', 'page', 'pageSize'].map((key) => [key, url.searchParams.get(key) || undefined]));
    const result = await listMembers(user.id, params, (query) => logAdminAccess(query, user.id, null, 'list_member_types'));
    return Response.json(result, { headers: noStore });
  }

  if (request.method !== 'PUT') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  verifyRequestOrigin(request);
  const body = await request.json().catch(() => ({}));
  const memberId = typeof body.member === 'string' ? body.member : '';
  if (!assignableMemberTypes.includes(body.memberType)) return Response.json({ error: 'Please choose Free Member, Subscribed Member or Moderator.' }, { status: 422 });

  const [profile] = await db.sql`SELECT id FROM profiles WHERE id = ${memberId}`;
  if (!profile) return Response.json({ error: 'Member not found.' }, { status: 404 });
  const [admin] = await db.sql`SELECT 1 FROM member_admins WHERE user_id = ${memberId}`;
  if (admin) return Response.json({ error: 'Admins and owners are managed in Admin access.' }, { status: 409 });

  const isModerator = body.memberType === 'moderator';
  await db.sql`
    UPDATE profiles SET is_moderator = ${isModerator},
      membership_tier = CASE WHEN ${isModerator} THEN membership_tier ELSE ${body.memberType} END,
      updated_at = NOW()
    WHERE id = ${memberId}
  `;
  const result = await listMembers(user.id, { q: body.q, type: body.type, page: body.page },
    (query) => logAdminAccess(query, user.id, memberId, 'set_member_type', 'profile', memberId, body.memberType));
  return Response.json({ ok: true, ...result }, { headers: noStore });
}

export const config = { path: '/api/admin/member-types' };
