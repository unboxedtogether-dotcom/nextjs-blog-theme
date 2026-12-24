// 30-Day Barcode Challenge: dates, statuses, milestones and the Day 30
// assessment. Shared by the member pages, the server and the tests, so the
// browser and the server always agree on "which day is it".
//
// Dates are plain YYYY-MM-DD strings in UK time. Day 1 is the start date.

export const CHALLENGE_ID = 'barcode-30';
export const CHALLENGE_NAME = 'The 30-Day Barcode Challenge';
export const CHALLENGE_DAYS = 30;
export const FINAL_FORM_VERSION = 'final-v1';
export const INTENTIONS_FORM_VERSION = 'intentions-v1';

// Explicit consent for each set of optional answers. The wording and its
// version live together: change the version whenever the wording changes, so
// the consent history always shows which text a member agreed to.
const consentEnding = 'Only I and named Unboxed Together staff can see my individual answers. This is optional and separate from joining the challenge. I can withdraw this consent and delete these answers on this page at any time.';
export const challengeConsents = {
  intentions: {
    type: 'challenge_intentions',
    version: 'challenge-intentions-notice-v1',
    label: `I explicitly consent to Unboxed Together storing these answers, which may include information about my health and wellbeing, so I can look back on why I took part. ${consentEnding}`,
  },
  final_assessment: {
    type: 'challenge_assessment',
    version: 'challenge-assessment-notice-v2',
    label: `I explicitly consent to Unboxed Together storing these answers, which may include information about my health and wellbeing, to show my 30-day summary. Any team reporting is aggregated. ${consentEnding}`,
  },
};
// How far ahead a member may schedule their start.
export const MAX_START_AHEAD_DAYS = 180;
// How far back a start date may be set (for someone who started on paper).
export const MAX_START_BEHIND_DAYS = 14;

const DAY_MS = 86400000;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (value) => typeof value === 'string' && datePattern.test(value)
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
export const addDays = (date, count) => new Date(Date.parse(`${date}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
export const expectedCompletion = (start) => addDays(start, CHALLENGE_DAYS - 1);

// Today's date in the UK, whatever the server or browser clock zone.
export function ukToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export const statusLabels = {
  registered: 'Registered — awaiting start date',
  scheduled: 'Scheduled — start date selected',
  active: 'Active participant',
  completed: 'Completed',
  withdrawn: 'Withdrawn',
};

// Stored status plus dates -> what the member is now. 'scheduled' becomes
// 'active' on the start date without anyone having to press anything.
export function effectiveStatus({ status, start_date: start }, today) {
  if (status === 'completed' || status === 'withdrawn') return status;
  if (!start) return 'registered';
  return daysBetween(start, today) >= 0 ? 'active' : 'scheduled';
}

// Day number (1-30) while active, 0 before the start, and the real number
// of days since the start (31+) once the 30 days have passed.
export function challengeDay(start, today) {
  if (!start) return null;
  return daysBetween(start, today) + 1;
}

export function progressSummary(participant, today) {
  const status = effectiveStatus(participant, today);
  const start = participant.start_date || null;
  const day = challengeDay(start, today);
  const clampedDay = day === null ? 0 : Math.max(0, Math.min(CHALLENGE_DAYS, day));
  return {
    status,
    statusLabel: statusLabels[status],
    startDate: start,
    completionDate: start ? expectedCompletion(start) : null,
    day: status === 'active' ? clampedDay : (status === 'completed' ? CHALLENGE_DAYS : 0),
    rawDay: day,
    daysUntilStart: start && day < 1 ? 1 - day : 0,
    daysRemaining: status === 'active' ? Math.max(0, CHALLENGE_DAYS - clampedDay) : (status === 'completed' ? 0 : CHALLENGE_DAYS),
    percent: status === 'completed' ? 100 : Math.round((clampedDay / CHALLENGE_DAYS) * 100),
    finished30Days: day !== null && day >= CHALLENGE_DAYS,
  };
}

// Assessment schedule. Weekly check-ins use the existing weekly check-in
// form; a check-in counts for a milestone when its date falls within the
// window, so a few days early or up to six days late is fine.
export const milestones = [
  { key: 'baseline', day: 0, label: 'Baseline', detail: 'Before you start' },
  { key: 'week1', day: 7, label: 'Week 1 check-in', detail: 'Around Day 7' },
  { key: 'week2', day: 14, label: 'Week 2 check-in', detail: 'Around Day 14' },
  { key: 'week3', day: 21, label: 'Week 3 check-in', detail: 'Around Day 21' },
  { key: 'week4', day: 28, label: 'Week 4 check-in', detail: 'Around Day 28' },
  { key: 'final', day: 30, label: 'Final assessment', detail: 'Day 30 or later' },
];
export const WINDOW_BEFORE = 3;
export const WINDOW_AFTER = 6;

export function milestoneWindow(start, day) {
  return { from: addDays(start, day - 1 - WINDOW_BEFORE), to: addDays(start, day - 1 + WINDOW_AFTER) };
}

/**
 * @param start  YYYY-MM-DD or null
 * @param today  YYYY-MM-DD
 * @param facts  { baselineDone: bool, checkinDates: ['YYYY-MM-DD', ...], finalDone: bool }
 */
export function milestoneStates(start, today, { baselineDone = false, checkinDates = [], finalDone = false } = {}) {
  const used = new Set();
  return milestones.map((milestone) => {
    if (milestone.key === 'baseline') return { ...milestone, state: baselineDone ? 'done' : 'due', date: start ? addDays(start, -1) : null };
    if (!start) return { ...milestone, state: 'upcoming', date: null };
    const date = addDays(start, milestone.day - 1);
    if (milestone.key === 'final') {
      if (finalDone) return { ...milestone, state: 'done', date };
      return { ...milestone, state: daysBetween(date, today) >= 0 ? 'due' : 'upcoming', date };
    }
    const { from, to } = milestoneWindow(start, milestone.day);
    const match = checkinDates.find((entry) => !used.has(entry) && entry >= from && entry <= to);
    if (match) {
      used.add(match);
      return { ...milestone, state: 'done', date, completedOn: match };
    }
    if (today < from) return { ...milestone, state: 'upcoming', date };
    if (today <= to) return { ...milestone, state: 'due', date };
    // Missing a check-in is never a failure; it is simply shown as missed.
    return { ...milestone, state: 'missed', date };
  });
}

export function validateStartDate(value, today) {
  if (!isIsoDate(value)) return 'Please choose a valid start date.';
  const offset = daysBetween(today, value);
  if (offset > MAX_START_AHEAD_DAYS) return `Please choose a start date within the next ${MAX_START_AHEAD_DAYS} days.`;
  if (offset < -MAX_START_BEHIND_DAYS) return `A start date can be at most ${MAX_START_BEHIND_DAYS} days in the past.`;
  return '';
}

// Encouraging, guilt-free messages for each stage.
export function encouragement(summary) {
  if (summary.status === 'registered') return 'Start whenever you are ready. Pick a date that suits your week — there is no rush.';
  if (summary.status === 'scheduled') return `You start in ${summary.daysUntilStart} ${summary.daysUntilStart === 1 ? 'day' : 'days'}. A good moment to read the guide, plan a simple first shop and record your baseline.`;
  if (summary.status === 'completed') return 'You finished the 30 days. Whatever you noticed — or did not notice — is useful information about you.';
  if (summary.status === 'withdrawn') return 'You stepped away from the challenge. You are welcome back whenever you like.';
  if (summary.finished30Days) return 'You have reached Day 30. When you are ready, complete your final assessment and mark the challenge as finished.';
  if (summary.day <= 3) return 'The first few days are about noticing, not perfection. Read one label today.';
  if (summary.day <= 10) return 'Missed a day or ate something from a packet? That is fine. This is about awareness, not a perfect record.';
  if (summary.day <= 20) return 'Halfway territory. Which small change has been easiest to keep? Keep that one going.';
  return 'Nearly there. Think about which changes you would like to keep after Day 30.';
}

// Day 30 assessment. Every comparison question offers better, no change and
// worse equally, and "not sure" — nothing presumes a positive result.
const compare = ['Better', 'About the same', 'Worse', 'Not sure'];
export const finalAssessment = [
  { key: 'overall', label: 'How do you feel overall compared with Day 1?', options: compare },
  { key: 'energy', label: 'Have you noticed any change in your energy?', options: compare },
  { key: 'sleep', label: 'Have you noticed any change in your sleep?', options: compare },
  { key: 'focus', label: 'Have you noticed any change in your focus?', options: compare },
  { key: 'mood', label: 'Have you noticed any change in your mood?', options: compare },
  { key: 'digestion', label: 'Have you noticed any change in your digestion?', options: compare },
  { key: 'shopping', label: 'Have your shopping habits changed?', options: ['A lot', 'A little', 'Not really', 'Not at all'] },
  { key: 'labels', label: 'Are you reading ingredient labels more often?', options: ['Much more often', 'A bit more often', 'About the same', 'Less often'] },
  { key: 'suppliers', label: 'Have you discovered any local food suppliers?', options: ['Yes, and I use them', 'Yes, but I have not used them yet', 'No', 'I already used local suppliers'] },
  { key: 'recommend', label: 'Would you recommend the challenge to someone else?', options: ['Yes', 'Maybe', 'No'] },
  { key: 'goBack', label: 'Would you want to return to your previous eating habits?', options: ['Yes, fully', 'Partly', 'No', 'Not sure yet'] },
];
export const finalAssessmentText = [
  { key: 'biggestChallenge', label: 'What was the biggest challenge? (optional)' },
  { key: 'learned', label: 'What did you learn about yourself? (optional)' },
  { key: 'continue', label: 'Which changes would you like to continue? (optional)' },
];

export const intentionQuestions = [
  { key: 'why', label: 'Why are you taking part?', multi: true, options: ['Curiosity', 'More energy', 'Better sleep', 'Better focus', 'Digestion', 'Mood', 'Understanding labels', 'Family health', 'Supporting local food', 'Something else'] },
  { key: 'hope', label: 'What do you hope to notice?', multi: true, options: ['How I feel after meals', 'Energy through the day', 'Sleep', 'Cravings', 'Digestion', 'Mood', 'What I actually buy', 'Nothing in particular'] },
  { key: 'difficult', label: 'What do you currently find difficult?', multi: true, options: ['Time', 'Budget', 'Cooking confidence', 'Family preferences', 'Cravings', 'Knowing what to buy', 'Access to shops', 'Energy to cook'] },
];

const textLimit = 600;
const cleanText = (value) => (typeof value === 'string' ? value.trim().slice(0, textLimit) : '');

// Keeps only known answers. Missing answers stay missing (never zero).
export function cleanFinalAnswers(input = {}) {
  const answers = {};
  for (const question of finalAssessment) {
    if (question.options.includes(input[question.key])) answers[question.key] = input[question.key];
  }
  for (const question of finalAssessmentText) {
    const text = cleanText(input[question.key]);
    if (text) answers[question.key] = text;
  }
  return answers;
}

export function cleanIntentions(input = {}) {
  const answers = {};
  for (const question of intentionQuestions) {
    const values = Array.isArray(input[question.key]) ? input[question.key].filter((value) => question.options.includes(value)) : [];
    if (values.length) answers[question.key] = [...new Set(values)];
  }
  const note = cleanText(input.note);
  if (note) answers.note = note;
  const shopping = cleanText(input.shoppingChanges);
  if (shopping) answers.shoppingChanges = shopping;
  return answers;
}

// Small groups are hidden in admin analytics so no one can be singled out.
export const MIN_GROUP_SIZE = 5;
export const suppress = (count) => (count >= MIN_GROUP_SIZE ? count : null);
