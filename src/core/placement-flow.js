// Pure state for the placement test. Every question also has an "unknown" choice that counts wrong.
import { scorePlacement } from './placement.js';
import { tierInfo } from './tier.js';

export const UNKNOWN = -1;

export function createFlow(items) {
  return { items, pos: 0, answers: [] };
}

export const isDone = (f) => f.pos >= f.items.length;

// qIndex guards against a double tap: only the question currently open can be answered.
export function answerQuestion(f, qIndex, choice) {
  if (isDone(f) || qIndex !== f.pos) return f;
  const item = f.items[f.pos];
  if (!Number.isInteger(choice) || choice < UNKNOWN || choice >= item.options.length) return f;
  return {
    ...f,
    pos: f.pos + 1,
    answers: [...f.answers, { level: item.level, correct: choice === item.answer }],
  };
}

export const flowResult = (f) => (isDone(f) ? scorePlacement(f.answers) : null);

// Records a placement result. A retake can raise placement.level but never lowers it,
// and tierHighWater only rises, so the displayed tier never drops.
export function applyPlacement(data, level, now) {
  const before = tierInfo(data).index;
  const prev = data.placement ? data.placement.level : 0;
  const stored = Math.max(prev, level);
  const next = { ...data, placement: { level: stored, takenAt: now }, updatedAt: now };
  const after = tierInfo(next).index;
  return {
    data: { ...next, tierHighWater: Math.max(data.tierHighWater ?? 0, after) },
    before,
    after,
    measured: level,
    lowered: prev > level,
  };
}
