import { addDays } from './dates.js';

export const INTERVAL_DAYS = [1, 2, 4, 7, 14, 30];

const MAX_BOX = INTERVAL_DAYS.length - 1;

export function gradeCard(card, { firstTryCorrect, revealedThai }, today, nowMs) {
  const prev = card ?? { box: 0, due: today, seen: 0, correct: 0, revealed: 0, updatedAt: nowMs };
  let box;
  let days;
  if (!firstTryCorrect) {
    box = 0;
    days = 1;
  } else if (revealedThai) {
    box = prev.box;
    days = 1;
  } else {
    box = Math.min(prev.box + 1, MAX_BOX);
    days = INTERVAL_DAYS[box];
  }
  return {
    ...prev, // unknown fields (added by later versions) survive grading
    box,
    due: addDays(today, days),
    seen: prev.seen + 1,
    correct: prev.correct + (firstTryCorrect ? 1 : 0),
    revealed: prev.revealed + (revealedThai ? 1 : 0),
    updatedAt: nowMs,
  };
}

export function isMastered(card) {
  return !!card && card.box >= 4;
}
