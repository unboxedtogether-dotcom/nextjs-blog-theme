import { FINAL_LEVEL, levelName, retryMessage, ukDateTime } from '../../../../utils/knowledge/config.mjs';

// Turns a finished round into the words on the receipt. Every line comes from
// the round itself: nothing is added that the player’s results do not show.

const modeNames = { level: 'Level round', daily: 'The Daily Unbox', friend: 'Friend challenge', practice: 'Practice', draft: 'Draft test' };

// Whole sentences only, so a shortened line never changes its meaning.
export function shorten(text, max = 230) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (value.length <= max) return value;
  const sentences = value.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [value];
  let out = '';
  for (const sentence of sentences) { if (out && (out + sentence).length > max) break; out += sentence; }
  return out.trim();
}

export function buildReceipt({ attempt, answers, stats, visitor = false, nextReady = false, demo = false }) {
  const { mode, level, score, total, passed } = attempt;
  const missed = answers.filter((item) => !item.correct);
  const right = answers.filter((item) => item.correct);
  const isLevel = mode === 'level';
  const won = isLevel && passed;

  let headline = score === total ? 'Every one correct' : score >= total * 0.8 ? 'Great work' : score >= total / 2 ? 'Good going' : 'Every answer teaches you something';
  let next = mode === 'daily' ? 'Five new questions arrive after midnight, UK time.' : mode === 'draft' ? 'Draft test only. Nothing has been saved to your progress.' : 'Practice never changes your levels. Play again whenever you like.';
  if (mode === 'friend') next = 'This was a friendly round, so your levels have not changed.';
  if (won) {
    headline = `Level ${level} passed`;
    if (level === FINAL_LEVEL) next = 'You have completed all 10 levels. Your certificate is ready.';
    else if (visitor && level >= 2) next = `Level ${level + 1} unlocked. Create a free account to keep going.`;
    else if (nextReady) next = `Level ${level + 1} unlocked: ${levelName(level + 1)}.`;
    else next = `Your pass is saved. Level ${level + 1}, ${levelName(level + 1)}, is still being written.`;
  } else if (isLevel || (mode === 'draft' && passed === false)) {
    headline = attempt.pass_mark - score <= 2 ? 'So close' : 'Keep going';
    next = mode === 'draft' ? next : retryMessage(level, score);
  }

  // One thing learnt: something they missed if possible, otherwise a fact.
  const lesson = missed.find((item) => item.content.explanation) || right.find((item) => item.content.didYouKnow) || right[0];
  const learnt = lesson ? shorten(lesson.correct && lesson.content.didYouKnow ? lesson.content.didYouKnow : lesson.content.explanation) : null;
  // The takeaway is a reviewed shopping tip, or failing that reviewed wording
  // from a label or everyday food question in this round.
  const tip = answers.find((item) => item !== lesson && item.content.shoppingTip) || answers.find((item) => item.content.shoppingTip);
  const label = ['Food labels', 'Everyday food'].map((name) => answers.find((item) => item.category === name && item !== lesson)).find(Boolean);
  const takeaway = tip ? tip.content.shoppingTip : label ? shorten(label.content.didYouKnow || label.content.explanation) : null;

  // A topic to revisit must have been missed in this round. Where several were,
  // the one with the lowest record so far is named.
  const accuracy = (category) => stats.topics.find((row) => row.category === category)?.accuracy ?? 0;
  const missedTopics = [...new Set(missed.map((item) => item.category))].sort((a, b) => accuracy(a) - accuracy(b));
  const strongest = stats.strongest.length === 1 && right.some((item) => item.category === stats.strongest[0]) ? stats.strongest[0] : null;
  const gotRight = strongest ? [] : [...new Set(right.map((item) => item.category))].filter((name) => !missedTopics.includes(name)).slice(0, 3);

  return {
    id: attempt.id, mode, modeName: modeNames[mode], level, levelName: level ? levelName(level) : null, batch: attempt.batch_id || null, date: ukDateTime(attempt.finished_at), score, total, passed,
    headline, next, badge: won ? { level, name: levelName(level), isNew: attempt.first_pass } : null, learnt: learnt || null, takeaway: takeaway || null, revisit: missedTopics[0] || null, strongest, gotRight,
    unlocked: won && level < FINAL_LEVEL && !(visitor && level >= 2) && nextReady ? level + 1 : null, needsAccount: won && visitor && level >= 2, complete: won && level === FINAL_LEVEL,
    draft: mode === 'draft', demo, canShare: mode !== 'draft',
  };
}
