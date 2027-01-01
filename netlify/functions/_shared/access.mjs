import { getUser } from '@netlify/identity';
import { authoriseAdmin, ensureProfile, withMemberAccess } from './member-access.mjs';
import { withConfirmedAccount } from './identity-accounts.mjs';
import { CHALLENGE_ID, effectiveStatus, ukToday } from '../../../utils/barcode-challenge/schedule.mjs';

// The one place that decides who may receive member-only and participant-only
// content. Every endpoint returning that content starts here. What the browser
// shows is only ever a courtesy; these checks are the protection.
//
//   verified member   signed in with Netlify Identity + email address confirmed
//   participant       verified member + a challenge record that is not withdrawn
//
// Paid publications do not use this: purchases and subscriptions have their own
// entitlement records (see education.mjs) and never depend on the challenge.
// Moderators are ordinary members here. An allowlisted admin or owner may
// preview participant content; that creates no participant record.

export const privateHeaders = {
  'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff',
};

const messages = {
  sign_in: 'Create your free account or sign in to continue.',
  verify_email: 'Please confirm your email address first, using the link in the email we sent you.',
  join: 'Join the free 30-Day Barcode Challenge to unlock this.',
  rejoin: 'You have withdrawn from the challenge. Rejoin to unlock this again.',
};

// `need` tells the page which button to show: sign_in, verify_email, join or rejoin.
export const refuse = (need, error = messages[need]) => ({
  need,
  response: Response.json({ error, need }, { status: need === 'sign_in' ? 401 : 403, headers: privateHeaders }),
});

export async function isVerified(user) {
  return Boolean((await withConfirmedAccount(user))?.confirmedAt);
}

// Resolves to { user } or { need, response }.
export async function requireVerifiedMember() {
  const user = await withConfirmedAccount(await getUser());
  if (!user) return refuse('sign_in');
  if (!user.confirmedAt) return refuse('verify_email');
  return { user };
}

// The member's challenge status today, or null if they never joined.
export async function challengeStatus(userId) {
  const [row] = await withMemberAccess(userId, (query) => query(
    'SELECT status, start_date::text AS start_date FROM challenge_participants WHERE user_id = $1 AND challenge_id = $2',
    [userId, CHALLENGE_ID],
  ));
  return row ? effectiveStatus(row, ukToday()) : null;
}

// Resolves to { user, status, preview } or { need, response }. With
// `allowPreview`, `preview` is true for an admin or owner who is not taking part.
export async function requireParticipant({ allowPreview = false } = {}) {
  const member = await requireVerifiedMember();
  if (member.response) return member;
  await ensureProfile(member.user);
  const status = await challengeStatus(member.user.id);
  if (status && status !== 'withdrawn') return { ...member, status, preview: false };
  if (allowPreview && await authoriseAdmin(member.user)) return { ...member, status, preview: true };
  return refuse(status ? 'rejoin' : 'join');
}
