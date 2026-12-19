import { json, requireAdmin } from './_shared/admin-guard.mjs';
import { logAdminAccess, withMemberAccess } from './_shared/member-access.mjs';
import { deployContext } from './_shared/education.mjs';
import { systemChecks } from './_shared/system-status.mjs';

// Restricted System status: configuration and health checks in plain
// English. Never returns keys, tokens, secrets or connection strings.
export default async function adminSystemStatus(request, context) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const { user, response } = await requireAdmin();
  if (response) return response;
  const deployment = deployContext(context);
  const checks = await systemChecks({ deployment });
  await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, 'view_system_status'), 'admin');
  return json({ checkedAt: new Date().toISOString(), environment: deployment || 'unknown', checks });
}

export const config = { path: '/api/admin/system-status' };
