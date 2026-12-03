// Presentation preferences for the guest membership invitation and banner.
// These values only decide what a guest is shown. They never identify anyone
// and never grant access to member or team features: every member page and
// API still checks the Netlify Identity session on the server.
//
// localStorage  ut_invite         { dismissedAt, never }  how the pop-up was last dismissed
// sessionStorage ut_invite_seen   '1'                     the pop-up already appeared this visit
// sessionStorage ut_banner_closed '1'                     the banner was closed this visit
// localStorage  ut_return_to      { path, at }            where a new member was browsing before joining
import { safeReturnPath } from './auth-errors';

const INVITE_KEY = 'ut_invite';
const SEEN_KEY = 'ut_invite_seen';
const BANNER_KEY = 'ut_banner_closed';
const RETURN_KEY = 'ut_return_to';
const DAY = 24 * 60 * 60 * 1000;
export const INVITE_QUIET_DAYS = 7;
export const INVITE_DELAY_MS = 9000;

// Falls back to memory when storage is blocked, so one browsing session still
// behaves consistently across client-side page changes.
const memory = new Map();
function store(kind) {
  try {
    const target = window[kind];
    const probe = '__ut_probe__';
    target.setItem(probe, '1');
    target.removeItem(probe);
    return target;
  } catch {
    return null;
  }
}
const read = (kind, key) => {
  const target = store(kind);
  return target ? target.getItem(key) : memory.get(`${kind}:${key}`) ?? null;
};
const write = (kind, key, value) => {
  const target = store(kind);
  if (target) {
    try { target.setItem(key, value); return; } catch { /* full or blocked */ }
  }
  memory.set(`${kind}:${key}`, value);
};
const remove = (kind, key) => {
  const target = store(kind);
  if (target) { try { target.removeItem(key); } catch { /* ignore */ } }
  memory.delete(`${kind}:${key}`);
};

export const storageAvailable = () => typeof window !== 'undefined' && Boolean(store('localStorage'));

function inviteRecord() {
  try {
    const value = JSON.parse(read('localStorage', INVITE_KEY) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

// Whether the guest has dismissed the pop-up at some point (so the smaller banner applies).
export const hasDismissedInvite = () => Boolean(inviteRecord());

// The pop-up appears for a new guest, or once per browsing session after a
// quiet period of at least seven days, unless they chose "Don't show this again".
// When storage is blocked we cannot remember a dismissal, so the pop-up is
// skipped entirely rather than repeating on every page load.
export function inviteIsDue(now = Date.now()) {
  if (!storageAvailable()) return false;
  if (read('sessionStorage', SEEN_KEY) === '1') return false;
  const record = inviteRecord();
  if (!record) return true;
  if (record.never) return false;
  return !(Number(record.dismissedAt) > now - INVITE_QUIET_DAYS * DAY);
}

export const markInviteSeen = () => write('sessionStorage', SEEN_KEY, '1');

export function dismissInvite({ never = false } = {}) {
  write('localStorage', INVITE_KEY, JSON.stringify({ dismissedAt: Date.now(), never: Boolean(never) }));
  markInviteSeen();
}

export const bannerClosed = () => read('sessionStorage', BANNER_KEY) === '1';
export const closeBanner = () => write('sessionStorage', BANNER_KEY, '1');

// Pages where an invitation would get in the way: sign-up, login, email-link
// handling, the questionnaires and the private member area.
const QUIET_PREFIXES = ['/signup', '/login', '/auth', '/onboarding', '/forgot-password', '/reset-password', '/members', '/join-us'];
export const isQuietPath = (pathname = '') => QUIET_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

// Return destination after joining. Only same-site public paths are kept.
export function rememberReturnPath(value) {
  const path = safeReturnPath(value, '');
  if (!path || path === '/' || isQuietPath(path.split(/[?#]/)[0])) return;
  write('localStorage', RETURN_KEY, JSON.stringify({ path, at: Date.now() }));
}

export const clearReturnPath = () => remove('localStorage', RETURN_KEY);

export function readReturnPath() {
  try {
    const value = JSON.parse(read('localStorage', RETURN_KEY) || 'null');
    if (!value || Number(value.at) < Date.now() - INVITE_QUIET_DAYS * DAY) return '';
    const path = safeReturnPath(value.path, '');
    return path && !isQuietPath(path.split(/[?#]/)[0]) ? path : '';
  } catch {
    return '';
  }
}

// The sign-up link used by every "Join for free" button, carrying the page
// the visitor was on so they can come back to it after joining.
export const joinHref = (from) => {
  const path = safeReturnPath(from, '');
  return path && path !== '/' && !isQuietPath(path.split(/[?#]/)[0]) ? `/signup?next=${encodeURIComponent(path)}` : '/signup';
};
export const loginHref = (from) => {
  const path = safeReturnPath(from, '');
  return path && path !== '/' && !isQuietPath(path.split(/[?#]/)[0]) ? `/login?next=${encodeURIComponent(path)}` : '/login';
};
