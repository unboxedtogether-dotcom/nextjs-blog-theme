import { getUser } from '@netlify/identity';
import { authoriseAdmin, notAllowlistedMessage, withMemberAccess } from './_shared/member-access.mjs';
import { loadIdentityAccounts } from './_shared/identity-accounts.mjs';
import { reconcileIdentityAccounts } from './_shared/member-directory.mjs';

// Read-only questionnaire access for Identity users with the `admin` role.
// Every request is written to the admin access log.
export default async function adminQuestionnaires(request) {
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to continue.' }, { status: 401 });
  if (!(user.roles || []).includes('admin')) return Response.json({ error: 'You do not have access to member questionnaires.' }, { status: 403 });
  if (!(await authoriseAdmin(user))) return Response.json({ error: notAllowlistedMessage }, { status: 403 });

  const memberId = new URL(request.url).searchParams.get('member');
  const accounts = memberId ? null : await loadIdentityAccounts();
  // Lists every registered account, including ones that never opened the member area.
  if (accounts) await reconcileIdentityAccounts(accounts);

  const result = await withMemberAccess(user.id, async (query) => {
    await query('INSERT INTO questionnaire_admin_access_log (admin_user_id, member_user_id, action) VALUES ($1, $2, $3)', [user.id, memberId, memberId ? 'view_questionnaire' : 'list_questionnaires']);

    if (!memberId) {
      // Every member, including those who have not started the form yet.
      // Filtered, searched and paged here so totals cover everyone.
      const url = new URL(request.url);
      const filters = {
        completed: 'w.completed_at IS NOT NULL',
        not_completed: 'w.completed_at IS NULL',
        consent: 'h.consent_given_at IS NOT NULL',
        optional_none: "w.completed_at IS NOT NULL AND COALESCE((h.section_2_saved_at IS NOT NULL)::int + (h.section_3_saved_at IS NOT NULL)::int + (h.section_4_saved_at IS NOT NULL)::int, 0) = 0",
        optional_partial: "COALESCE((h.section_2_saved_at IS NOT NULL)::int + (h.section_3_saved_at IS NOT NULL)::int + (h.section_4_saved_at IS NOT NULL)::int, 0) BETWEEN 1 AND 2",
        optional_all: "h.section_2_saved_at IS NOT NULL AND h.section_3_saved_at IS NOT NULL AND h.section_4_saved_at IS NOT NULL",
      };
      const where = filters[url.searchParams.get('filter')] || 'TRUE';
      const term = (url.searchParams.get('q') || '').trim().slice(0, 100);
      const pattern = term ? `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
      const size = Math.min(100, Math.max(10, Number(url.searchParams.get('pageSize')) || 25));
      const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
      const members = await query(`
        SELECT p.id, p.display_name, p.marketing_consent, COALESCE(p.account_email, w.answers->>'email') AS email,
          w.completed_at, w.updated_at, h.consent_given_at,
          h.section_2_saved_at, h.section_3_saved_at, h.section_4_saved_at, COUNT(*) OVER () AS total_rows
        FROM profiles p
        LEFT JOIN member_welcome_details w ON w.user_id = p.id
        LEFT JOIN member_health_information h ON h.user_id = p.id
        WHERE ${where} AND ($1::text IS NULL OR p.display_name ILIKE $1 OR p.account_email ILIKE $1)
        ORDER BY (w.user_id IS NULL), GREATEST(w.updated_at, h.updated_at, p.created_at) DESC
        LIMIT $2 OFFSET $3
      `, [pattern, size, (page - 1) * size]);
      const [totals] = await query(`
        SELECT COUNT(*)::int AS members, COUNT(w.completed_at)::int AS completed, COUNT(h.consent_given_at)::int AS consent,
          COUNT(*) FILTER (WHERE w.completed_at IS NULL)::int AS not_completed,
          COUNT(*) FILTER (WHERE ${filters.optional_none})::int AS optional_none,
          COUNT(*) FILTER (WHERE ${filters.optional_partial})::int AS optional_partial,
          COUNT(*) FILTER (WHERE ${filters.optional_all})::int AS optional_all
        FROM profiles p LEFT JOIN member_welcome_details w ON w.user_id = p.id LEFT JOIN member_health_information h ON h.user_id = p.id
      `);
      const total = members[0] ? Number(members[0].total_rows) : 0;
      return {
        members: members.map(({ total_rows: _ignored, ...member }) => ({ ...member, email: accounts?.get(member.id)?.email || member.email })),
        totals, total, page, pages: Math.max(1, Math.ceil(total / size)),
      };
    }

    const [profile] = await query('SELECT id, display_name, marketing_consent, marketing_consented_at, marketing_withdrawn_at FROM profiles WHERE id = $1', [memberId]);
    if (!profile) return null;
    const [welcome] = await query('SELECT answers, adult_confirmed_at, completed_at, updated_at FROM member_welcome_details WHERE user_id = $1', [memberId]);
    const [health] = await query(`
      SELECT consent_name, consent_given_at, answers, section_2_saved_at, section_3_saved_at, section_4_saved_at, updated_at
      FROM member_health_information WHERE user_id = $1
    `, [memberId]);
    const consentHistory = await query('SELECT consent_type, action, recorded_name, recorded_at FROM member_consent_events WHERE user_id = $1 ORDER BY recorded_at DESC', [memberId]);
    return { member: { profile, welcome: welcome || null, health: health || null, consentHistory } };
  }, 'admin');

  if (!result) return Response.json({ error: 'Member not found.' }, { status: 404 });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
}

export const config = { path: '/api/admin/questionnaires' };
