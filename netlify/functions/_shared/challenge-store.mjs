import { asOwner, isUuid, loadProgressEntries, progressConsentState } from './progress-store.mjs';
import {
  CHALLENGE_ID, FINAL_FORM_VERSION, INTENTIONS_FORM_VERSION, addDays, challengeConsents,
  effectiveStatus, expectedCompletion, milestoneStates, progressSummary, ukToday, validateStartDate,
} from '../../../utils/barcode-challenge/schedule.mjs';
import { cleanFinalAnswers, cleanIntentions, finalAssessment, finalAssessmentText, intentionQuestions } from './challenge-content/assessment.mjs';

export class ChallengeError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Every query below runs inside withMemberAccess(userId, ...), so Row Level
// Security limits it to the signed-in member's own rows.

export const logEvent = (query, userId, type, guideVersion = null) => query(
  'INSERT INTO challenge_events (user_id, challenge_id, event_type, guide_version) VALUES ($1, $2, $3, $4)',
  [userId, CHALLENGE_ID, type, guideVersion],
);

export async function loadChallenge(query) {
  const [challenge] = await query('SELECT id, name, duration_days, current_guide_version, is_open FROM challenges WHERE id = $1', [CHALLENGE_ID]);
  return challenge;
}

export async function loadParticipant(query, userId) {
  const [row] = await query(`
    SELECT id, status, registered_at, first_guide_download_at, start_date::text AS start_date,
      expected_completion_date::text AS expected_completion_date, completed_at, withdrawn_at, final_assessment_at, reminders_opt_in
    FROM challenge_participants WHERE user_id = $1 AND challenge_id = $2
  `, [userId, CHALLENGE_ID]);
  return row || null;
}

// Keeps the stored status in step with the calendar (scheduled -> active).
async function syncStatus(query, userId, participant, today) {
  const next = effectiveStatus(participant, today);
  if (next !== participant.status && ['scheduled', 'active', 'registered'].includes(next)) {
    await query('UPDATE challenge_participants SET status = $3, updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2', [userId, CHALLENGE_ID, next]);
    return { ...participant, status: next };
  }
  return participant;
}

const pickScores = (entry) => (entry ? {
  date: entry.entryDate || String(entry.submittedAt).slice(0, 10),
  overall: entry.overall,
  categories: Object.fromEntries(Object.entries(entry.categories || {}).map(([key, value]) => [key, value.status === 'complete' ? value.score : null])),
} : null);

export async function loadChallengeState(query, userId) {
  const today = ukToday();
  const challenge = await loadChallenge(query);
  let participant = await loadParticipant(query, userId);
  if (!participant) return { today, challenge: { name: challenge.name, isOpen: challenge.is_open }, enrolled: false };
  participant = await syncStatus(query, userId, participant, today);

  const [baseline] = await query('SELECT baseline_date::text AS baseline_date FROM member_baselines WHERE user_id = $1', [userId]);
  const checkins = await query(`
    SELECT COALESCE(entry_date, timezone('Europe/London', submitted_at)::date)::text AS day
    FROM member_form_submissions WHERE user_id = $1 AND form_type = 'weekly_checkin' AND revision_of IS NULL ORDER BY 1
  `, [userId]);
  const responses = await query('SELECT response_type, answers, submitted_at, updated_at FROM challenge_responses WHERE user_id = $1 AND challenge_id = $2', [userId, CHALLENGE_ID]);
  const testimonials = await query('SELECT id, body, display_name, publish_consent, status, created_at FROM challenge_testimonials WHERE user_id = $1 AND challenge_id = $2 ORDER BY created_at DESC', [userId, CHALLENGE_ID]);
  const [downloads] = await query("SELECT COUNT(*)::int AS total FROM challenge_events WHERE user_id = $1 AND challenge_id = $2 AND event_type = 'guide_downloaded'", [userId, CHALLENGE_ID]);
  const progressConsent = await progressConsentState(query, userId);
  const assessmentConsent = await challengeConsentState(query, userId, 'final_assessment');
  const intentionsConsent = await challengeConsentState(query, userId, 'intentions');

  const summary = progressSummary(participant, today);
  const final = responses.find((row) => row.response_type === 'final_assessment');
  const intentions = responses.find((row) => row.response_type === 'intentions');

  // Baseline versus the latest check-in made since the challenge began.
  let comparison = null;
  if (progressConsent.given && baseline) {
    const { entries } = await loadProgressEntries(query, userId);
    const baselineEntry = entries.find((entry) => entry.formType === 'baseline_wellbeing');
    const since = participant.start_date ? addDays(participant.start_date, -3) : null;
    const during = entries
      .filter((entry) => entry.formType === 'weekly_checkin' && since && (entry.entryDate || String(entry.submittedAt).slice(0, 10)) >= since)
      .sort((a, b) => (a.weekNumber - b.weekNumber));
    comparison = { baseline: pickScores(baselineEntry), weeks: during.map(pickScores), latest: pickScores(during.at(-1)) };
  }

  return {
    today,
    challenge: { name: challenge.name, isOpen: challenge.is_open, guideVersion: challenge.current_guide_version },
    enrolled: true,
    participant: {
      status: participant.status,
      registeredAt: participant.registered_at,
      firstGuideDownloadAt: participant.first_guide_download_at,
      startDate: participant.start_date,
      expectedCompletionDate: participant.expected_completion_date,
      completedAt: participant.completed_at,
      withdrawnAt: participant.withdrawn_at,
      finalAssessmentAt: participant.final_assessment_at,
      remindersOptIn: participant.reminders_opt_in,
      guideDownloads: downloads.total,
    },
    summary,
    milestones: milestoneStates(participant.start_date, today, {
      baselineDone: Boolean(baseline), checkinDates: checkins.map((row) => row.day), finalDone: Boolean(final),
    }),
    baselineDate: baseline?.baseline_date || null,
    progressConsent: progressConsent.given,
    assessmentConsent: assessmentConsent.current,
    intentionsConsent: intentionsConsent.current,
    // Answers saved before this consent was asked for. The member chooses
    // whether to keep or delete them; nothing is removed for them.
    intentionsNeedConsent: Boolean(intentions) && !intentionsConsent.given,
    comparison,
    final: final ? { answers: final.answers, submittedAt: final.submitted_at, updatedAt: final.updated_at } : null,
    intentions: intentions ? { answers: intentions.answers, updatedAt: intentions.updated_at } : null,
    testimonials,
    // Question wording travels with the record so it is never in a public page
    // script. A withdrawn member still sees, exports and deletes their answers.
    assessment: participant.status === 'withdrawn' ? null : { questions: finalAssessment, text: finalAssessmentText, intentions: intentionQuestions },
  };
}

// Joining is idempotent: a second request (or a second download) returns the
// existing record. Withdrawn members who join again are re-activated where they
// left off: dates, answers and an earned completion are all kept.
export async function enrol(query, userId, source = 'web') {
  const challenge = await loadChallenge(query);
  const existing = await loadParticipant(query, userId);
  if (existing && existing.status !== 'withdrawn') return { created: false };
  if (!challenge.is_open && !existing) throw new ChallengeError(403, 'The challenge is not open for new participants at the moment.');
  if (existing) {
    await query(`
      UPDATE challenge_participants SET status = CASE WHEN completed_at IS NOT NULL THEN 'completed' WHEN start_date IS NULL THEN 'registered' ELSE 'scheduled' END,
        withdrawn_at = NULL, updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2
    `, [userId, CHALLENGE_ID]);
    await logEvent(query, userId, 'rejoined');
    return { created: false, rejoined: true };
  }
  const rows = await query(`
    INSERT INTO challenge_participants (user_id, challenge_id, source) VALUES ($1, $2, $3)
    ON CONFLICT (user_id, challenge_id) DO NOTHING RETURNING id
  `, [userId, CHALLENGE_ID, source === 'app' ? 'app' : 'web']);
  if (rows.length) await logEvent(query, userId, 'enrolled');
  return { created: rows.length > 0 };
}

// `given`: the latest event is a consent. `current`: it covers today's wording.
async function challengeConsentState(query, userId, kind) {
  const { type, version } = challengeConsents[kind];
  const [latest] = await query('SELECT action, notice_version FROM member_consent_events WHERE user_id = $1 AND consent_type = $2 ORDER BY recorded_at DESC LIMIT 1', [userId, type]);
  const given = latest?.action === 'given';
  return { given, current: given && latest.notice_version === version };
}

async function requireParticipant(query, userId, { allowWithdrawn = false } = {}) {
  const participant = await loadParticipant(query, userId);
  if (!participant) throw new ChallengeError(404, 'Please join the challenge first.');
  if (!allowWithdrawn && participant.status === 'withdrawn') throw new ChallengeError(409, 'You have withdrawn from the challenge. Join again to continue.');
  return participant;
}

export async function setStartDate(query, userId, value) {
  const participant = await requireParticipant(query, userId);
  if (participant.status === 'completed') throw new ChallengeError(409, 'You have already completed the challenge.');
  const today = ukToday();
  const problem = validateStartDate(value, today);
  if (problem) throw new ChallengeError(422, problem);
  const status = effectiveStatus({ status: 'scheduled', start_date: value }, today);
  const [updated] = await query(`
    UPDATE challenge_participants SET start_date = $3::date, expected_completion_date = $4::date, status = $5, updated_at = NOW()
    WHERE user_id = $1 AND challenge_id = $2 AND status NOT IN ('completed', 'withdrawn')
      AND start_date IS NOT DISTINCT FROM $6::date
    RETURNING id
  `, [userId, CHALLENGE_ID, value, expectedCompletion(value), status, participant.start_date]);
  if (!updated) return { started: false };
  await logEvent(query, userId, participant.start_date ? 'start_date_changed' : 'start_date_set');
  return { started: status === 'active' && effectiveStatus(participant, today) !== 'active' };
}

export async function withdraw(query, userId) {
  const participant = await requireParticipant(query, userId, { allowWithdrawn: true });
  if (participant.status === 'withdrawn') return;
  await query("UPDATE challenge_participants SET status = 'withdrawn', withdrawn_at = NOW(), updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2", [userId, CHALLENGE_ID]);
  await logEvent(query, userId, 'withdrawn');
}

// Completion only needs the 30 days to have passed. Missing an optional
// check-in or the final assessment never blocks it.
export async function complete(query, userId) {
  const participant = await requireParticipant(query, userId);
  if (participant.status === 'completed') return;
  const summary = progressSummary(participant, ukToday());
  if (!summary.finished30Days) throw new ChallengeError(409, 'You can mark the challenge as complete from Day 30.');
  const [updated] = await query("UPDATE challenge_participants SET status = 'completed', completed_at = NOW(), updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2 AND status NOT IN ('completed', 'withdrawn') RETURNING id", [userId, CHALLENGE_ID]);
  if (updated) await logEvent(query, userId, 'completed');
  return { completed: Boolean(updated) };
}

// Answers are only stored with the consent ticked in the same request, for the
// wording the member was actually shown.
async function requireChallengeConsent(query, userId, kind, body) {
  const { type, version } = challengeConsents[kind];
  if (body.consent !== true) throw new ChallengeError(422, 'Please tick the consent box to save your answers. They are optional.');
  if (body.noticeVersion !== version) throw new ChallengeError(409, 'The consent wording has been updated. Please reload the page and read it before saving.');
  if ((await challengeConsentState(query, userId, kind)).current) return;
  const [profile] = await query('SELECT display_name FROM profiles WHERE id = $1', [userId]);
  await query(`
    INSERT INTO member_consent_events (user_id, consent_type, action, recorded_name, notice_version)
    VALUES ($1, $2, 'given', $3, $4)
  `, [userId, type, profile?.display_name || null, version]);
}

async function upsertResponse(query, userId, type, version, answers) {
  await query(`
    INSERT INTO challenge_responses (user_id, challenge_id, response_type, form_version, answers)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    ON CONFLICT (user_id, challenge_id, response_type) DO UPDATE SET answers = EXCLUDED.answers, form_version = EXCLUDED.form_version, updated_at = NOW()
  `, [userId, CHALLENGE_ID, type, version, JSON.stringify(answers)]);
}

export async function saveFinalAssessment(query, userId, body) {
  const participant = await requireParticipant(query, userId);
  if (body.consent !== true) throw new ChallengeError(422, 'Please tick the consent box to save your answers. They are optional.');
  const summary = progressSummary(participant, ukToday());
  if (!summary.finished30Days && participant.status !== 'completed') throw new ChallengeError(409, 'The final assessment opens on Day 30.');
  const answers = cleanFinalAnswers(body.answers);
  if (!Object.keys(answers).length) throw new ChallengeError(422, 'Please answer at least one question, or skip the assessment.');
  await requireChallengeConsent(query, userId, 'final_assessment', body);
  await upsertResponse(query, userId, 'final_assessment', FINAL_FORM_VERSION, answers);
  await query('UPDATE challenge_participants SET final_assessment_at = COALESCE(final_assessment_at, NOW()), updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2', [userId, CHALLENGE_ID]);
  await logEvent(query, userId, 'final_assessment_submitted');
}

export async function saveIntentions(query, userId, body) {
  await requireParticipant(query, userId);
  const answers = cleanIntentions(body.answers);
  if (!Object.keys(answers).length) throw new ChallengeError(422, 'Please answer at least one question, or leave this section blank.');
  await requireChallengeConsent(query, userId, 'intentions', body);
  await upsertResponse(query, userId, 'intentions', INTENTIONS_FORM_VERSION, answers);
}

export async function setReminders(query, userId, value) {
  await requireParticipant(query, userId);
  await query('UPDATE challenge_participants SET reminders_opt_in = $3, updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2', [userId, CHALLENGE_ID, value === true]);
}

export async function submitTestimonial(query, userId, body) {
  await requireParticipant(query, userId);
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (text.length < 10 || text.length > 1500) throw new ChallengeError(422, 'Please write between 10 and 1,500 characters.');
  const name = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
  const consent = body.publishConsent === true;
  const [open] = await query("SELECT COUNT(*)::int AS total FROM challenge_testimonials WHERE user_id = $1 AND status = 'submitted'", [userId]);
  if (open.total >= 3) throw new ChallengeError(429, 'You already have experiences waiting for review. Thank you!');
  await query(`
    INSERT INTO challenge_testimonials (user_id, challenge_id, body, display_name, publish_consent, publish_consent_at)
    VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 THEN NOW() END)
  `, [userId, CHALLENGE_ID, text, name || null, consent]);
}

export async function withdrawTestimonial(query, userId, id) {
  await query("UPDATE challenge_testimonials SET status = 'withdrawn', publish_consent = FALSE WHERE id = $1 AND user_id = $2", [id, userId]);
}

// Permanently deletes a member's own Barcode Challenge answers and withdraws
// the matching consent. Registration, dates, completion and the content-free
// activity log stay, so the challenge itself carries on. Works after
// withdrawing from the challenge too. `scope` is one kind of answer, one
// shared experience ('testimonial' with its id) or 'all'.
export const challengeEraseScopes = ['intentions', 'final_assessment', 'testimonial', 'all'];
export function eraseChallengeAnswers(userId, scope, testimonialId = null) {
  if (!challengeEraseScopes.includes(scope)) throw new ChallengeError(422, 'Choose which answers to delete.');
  if (scope === 'testimonial' && !isUuid(testimonialId)) throw new ChallengeError(404, 'That entry could not be found.');
  return asOwner(userId, async (query) => {
    const erased = [];
    for (const kind of Object.keys(challengeConsents).filter((item) => scope === item || scope === 'all')) {
      const removed = await query('DELETE FROM challenge_responses WHERE user_id = $1 AND challenge_id = $2 AND response_type = $3 RETURNING id', [userId, CHALLENGE_ID, kind]);
      if (removed.length) erased.push(challengeConsents[kind].type);
      if (kind === 'final_assessment') await query('UPDATE challenge_participants SET final_assessment_at = NULL, updated_at = NOW() WHERE user_id = $1 AND challenge_id = $2 AND final_assessment_at IS NOT NULL', [userId, CHALLENGE_ID]);
      if ((await challengeConsentState(query, userId, kind)).given) {
        await query("INSERT INTO member_consent_events (user_id, consent_type, action, notice_version) VALUES ($1, $2, 'withdrawn', $3)", [userId, challengeConsents[kind].type, challengeConsents[kind].version]);
      }
    }
    if (scope === 'testimonial' || scope === 'all') {
      const removed = await query('DELETE FROM challenge_testimonials WHERE user_id = $1 AND ($2::uuid IS NULL OR id = $2::uuid) RETURNING id', [userId, scope === 'testimonial' ? testimonialId : null]);
      if (scope === 'testimonial' && !removed.length) throw new ChallengeError(404, 'That entry could not be found.');
      if (removed.length) erased.push('challenge_testimonial');
    }
    for (const type of erased) {
      await query("INSERT INTO member_record_events (user_id, actor_user_id, actor_role, action, form_type) VALUES ($1, $1, 'member', 'erased', $2)", [userId, type]);
    }
    return erased;
  });
}
