import { json, requireAdmin } from './_shared/admin-guard.mjs';

// Lightweight team area access check. It reads no member records, so a
// problem in one section (questionnaires, emails, payments) never blocks
// access to the others; each section loads its own data when opened.
export default async function adminSession(request) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const { user, role, response } = await requireAdmin();
  if (response) return response;
  return json({ ok: true, role, name: user.userMetadata?.full_name || user.name || '', email: user.email || '' });
}

export const config = { path: '/api/admin/session' };
