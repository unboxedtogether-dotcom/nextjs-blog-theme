// Remembers that a visitor asked to join the Barcode Challenge while they
// sign up, confirm their email and sign in, so they come straight back.
// It only decides where to send them; joining still needs their click and a
// verified Identity session on the server.
const KEY = 'ut_challenge_intent';
const MAX_AGE = 3 * 24 * 60 * 60 * 1000;
export const CHALLENGE_JOIN_PATH = '/barcode-challenge?join=1#join';
export const CHALLENGE_RETURN = '/barcode-challenge?join=1';

export function rememberChallengeIntent() {
  try { window.localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ }
}
export function hasChallengeIntent() {
  try {
    const at = Number(window.localStorage.getItem(KEY));
    return Number.isFinite(at) && at > Date.now() - MAX_AGE;
  } catch {
    return false;
  }
}
export function clearChallengeIntent() {
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
}
// True for a ?next= address that belongs to the challenge, so joining from any
// of its pages returns here even when the join button itself was not pressed.
export const isChallengeReturn = (path = '') => /^\/(?:members\/)?barcode-challenge(?:[/?#]|$)/.test(path);
export const challengeSignupHref = `/signup?next=${encodeURIComponent(CHALLENGE_RETURN)}`;
export const challengeLoginHref = `/login?next=${encodeURIComponent(CHALLENGE_RETURN)}`;
