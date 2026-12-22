import { identity } from './identity-bridge';

// The browser keeps the Identity user after the access token in the nf_jwt
// cookie has expired (for example after an hour away or a sleeping tab). The
// pages would then look signed in while every server request is refused,
// and the login page would send the visitor straight back. These helpers
// renew the token when it is close to expiry, or clear the stale session.
const SAFETY_SECONDS = 60;

function cookieExpiry() {
  if (typeof document === 'undefined') return 0;
  const match = /(?:^|; )nf_jwt=([^;]*)/.exec(document.cookie);
  if (!match) return 0;
  try {
    const payload = decodeURIComponent(match[1]).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).exp || 0;
  } catch {
    return 0;
  }
}

const fresh = () => cookieExpiry() - Date.now() / 1000 > SAFETY_SECONDS;

export async function ensureFreshSession() {
  if (fresh()) return true;
  await identity.refreshSession().catch(() => null);
  return fresh();
}

export function clearLocalSession() {
  for (const name of ['nf_jwt', 'nf_refresh']) {
    document.cookie = `${name}=; path=/; secure; samesite=lax; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
  try { window.localStorage.removeItem('gotrue.user'); } catch { /* storage unavailable */ }
}
