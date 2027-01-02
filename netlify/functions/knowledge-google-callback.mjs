import { requireAdmin } from './_shared/admin-guard.mjs';
import { logAdminAccess, withMemberAccess } from './_shared/member-access.mjs';
import { headers, knowledgeEnabled, notFound } from './_shared/knowledge/gate.mjs';
import { claimSignIn, exchangeCode, saveConnection, signInCookie } from './_shared/knowledge/google-access.mjs';
import { sheetClient } from './_shared/knowledge/google.mjs';
import { readAfterConnecting, sheetConfig } from './_shared/knowledge/bank.mjs';

// Where Google sends an owner back after they approve read-only access. The
// reply is accepted only for an owner who is signed in here, in the browser
// that started it, once. Everything else returns to the team area with a short
// reason from a fixed list; nothing from Google or the address is repeated.
const back = (result) => new Response(null, { status: 303, headers: { ...headers, 'Referrer-Policy': 'no-referrer', Location: `/members/admin?tab=knowledge&google=${result}`, 'Set-Cookie': signInCookie('', 0) } });
const reasons = { ENDED: 'expired', SCOPE: 'scope', NO_ACCESS: 'no_access', NOT_FOUND: 'not_found', TAB: 'tab', CLIENT: 'client', REDIRECT: 'redirect', POLICY: 'policy', API_OFF: 'api_off' };

async function finishSignIn(request) {
  const { user, role, response } = await requireAdmin();
  if (response) return back(response.status === 401 ? 'signed_out' : 'owner');
  if (role !== 'owner') return back('owner');
  const verifier = await claimSignIn(request, user.id);
  if (!verifier) return back('expired');
  const params = new URL(request.url).searchParams;
  if (params.has('error')) return back(params.get('error') === 'access_denied' ? 'cancelled' : params.get('error') === 'admin_policy_enforced' ? 'policy' : 'failed');
  const code = params.get('code');
  if (!code || code.length > 2000) return back('failed');
  try {
    const given = await exchangeCode(code, verifier);
    const config = await sheetConfig();
    if (config.id) await sheetClient.check(config, given.access_token);
    await saveConnection(user.id, given);
    await withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, 'connect_google_sheet'), 'admin');
    if (!config.id) return back('connected');
    const result = await readAfterConnecting();
    return back(result.ok ? 'synced' : 'connected');
  } catch (error) {
    if (error?.name !== 'SheetError') throw error;
    return back(reasons[error.code] || 'failed');
  }
}

// A person is waiting in front of this page, so even an unexpected fault sends
// them back with a message. The log gets the result's name and nothing else.
export default async function googleCallback(request, context) {
  if (!knowledgeEnabled(request, context)) return notFound();
  if (request.method !== 'GET') return new Response(null, { status: 405, headers });
  let response;
  try {
    response = await finishSignIn(request);
  } catch (error) {
    console.error('Knowledge Challenge Google sign-in failed', /^[0-9A-Z]{5}$/.test(error?.code || '') ? error.code : 'SERVICE_ERROR');
    response = back(error?.name === 'AccountDeletedError' ? 'signed_out' : 'failed');
  }
  console.info('Knowledge Challenge Google sign-in result:', new URL(response.headers.get('location'), request.url).searchParams.get('google'));
  return response;
}

// Written out in full because Netlify reads this without running the file: an
// imported name here leaves the address unrouted. A test keeps it in step with
// CALLBACK_PATH.
export const config = { path: '/api/admin/knowledge-challenge/google/callback' };
