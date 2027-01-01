import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { privateHandler } from './_shared/private-handler.mjs';
import { ensureProfile, withMemberAccess } from './_shared/member-access.mjs';
import { isVerified, privateHeaders as noStore, refuse } from './_shared/access.mjs';
import { isUuid } from './_shared/progress-store.mjs';
import {
  ChallengeError, complete, enrol, eraseChallengeAnswers, loadChallengeState, saveFinalAssessment, saveIntentions, setReminders, setStartDate,
  submitTestimonial, withdraw, withdrawTestimonial,
} from './_shared/challenge-store.mjs';

// The signed-in member's own Barcode Challenge record. The member id always
// comes from the verified Identity session, never from the request body.
async function barcodeChallenge(request) {
  const user = await getUser();
  if (!user) return Response.json({ error: 'Please log in to continue.' }, { status: 401, headers: noStore });
  await ensureProfile(user);

  if (request.method === 'GET') {
    return Response.json(await withMemberAccess(user.id, (query) => loadChallengeState(query, user.id)), { headers: noStore });
  }
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: noStore });
  verifyRequestOrigin(request);
  const body = await request.json().catch(() => ({}));
  // Joining needs a confirmed email address. Leaving the challenge, deleting
  // answers and everything else about an existing record never does.
  if (body.action === 'enrol' && !await isVerified(user)) return refuse('verify_email').response;

  try {
    if (body.action === 'delete_answers') {
      if (body.confirm !== true) throw new ChallengeError(422, 'Please confirm that you want to delete these answers.');
      await eraseChallengeAnswers(user.id, body.scope, body.id);
      return Response.json({ ok: true, state: await withMemberAccess(user.id, (query) => loadChallengeState(query, user.id)) }, { headers: noStore });
    }
    const result = await withMemberAccess(user.id, async (query) => {
      const actions = {
        enrol: () => enrol(query, user.id, body.source),
        start_date: () => setStartDate(query, user.id, body.startDate),
        withdraw: () => {
          if (body.confirm !== true) throw new ChallengeError(422, 'Please confirm that you want to withdraw.');
          return withdraw(query, user.id);
        },
        complete: () => complete(query, user.id),
        final_assessment: () => saveFinalAssessment(query, user.id, body),
        intentions: () => saveIntentions(query, user.id, body),
        reminders: () => setReminders(query, user.id, body.value),
        testimonial: () => submitTestimonial(query, user.id, body),
        withdraw_testimonial: () => {
          if (!isUuid(body.id)) throw new ChallengeError(404, 'That entry could not be found.');
          return withdrawTestimonial(query, user.id, body.id);
        },
      };
      const run = actions[body.action];
      if (!run) throw new ChallengeError(422, 'Unknown action.');
      const transition = await run();
      const state = await loadChallengeState(query, user.id);
      const milestone = body.action === 'enrol' && transition?.created ? 'registered'
        : body.action === 'start_date' && transition?.started ? 'started'
        : body.action === 'complete' && transition?.completed ? 'completed' : undefined;
      return { state, milestone };
    });
    return Response.json({ ok: true, ...result }, { headers: noStore });
  } catch (error) {
    if (error instanceof ChallengeError) return Response.json({ error: error.message }, { status: error.status, headers: noStore });
    if (error.code === '23505') return Response.json({ error: 'You have already joined the challenge.' }, { status: 409, headers: noStore });
    throw error;
  }
}

export default privateHandler('Barcode Challenge', barcodeChallenge);

export const config = { path: '/api/barcode-challenge' };
