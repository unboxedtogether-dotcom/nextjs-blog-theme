// Challenge-specific questions. Sent only to participants, with their record.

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
