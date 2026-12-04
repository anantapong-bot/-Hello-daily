// Round state machine. Pure: apply() never mutates its input.
import { gradeCard } from './srs.js';
import { pushAnswer } from './playerdata.js';
import { pointsForRound } from './points.js';
import { tierInfo } from './tier.js';

export function createRound(itemIds) {
  const queue = [];
  for (const itemId of itemIds) {
    for (const step of ['read', 'listen', 'arrange']) queue.push({ itemId, step, retry: false });
  }
  return { itemIds: [...itemIds], queue, pos: 0, failed: [], retryResults: {}, revealed: [] };
}

export function currentTask(s) {
  return s.pos < s.queue.length ? s.queue[s.pos] : null;
}

export function apply(s, e) {
  const task = currentTask(s);
  if (!task) return s;
  if (task.step === 'read') {
    if (e.type === 'reveal') {
      return s.revealed.includes(task.itemId) ? s : { ...s, revealed: [...s.revealed, task.itemId] };
    }
    if (e.type === 'next') return { ...s, pos: s.pos + 1 };
    return s;
  }
  if (e.type !== 'answer') return s;
  const next = { ...s, pos: s.pos + 1 };
  if (task.retry) {
    const prev = s.retryResults[task.itemId] || [];
    next.retryResults = { ...s.retryResults, [task.itemId]: [...prev, e.correct] };
  } else if (!e.correct) {
    if (!s.failed.includes(task.itemId)) next.failed = [...s.failed, task.itemId];
    next.queue = [...s.queue, { itemId: task.itemId, step: task.step, retry: true }];
  }
  return next;
}

export function progress(s) {
  const total = s.itemIds.length;
  const task = currentTask(s);
  if (!task) return { index: total, total, retrying: false };
  if (task.retry) return { index: total, total, retrying: true };
  return { index: s.itemIds.indexOf(task.itemId) + 1, total, retrying: false };
}

export function outcomes(s) {
  return s.itemIds.map((itemId) => {
    const failed = s.failed.includes(itemId);
    const results = s.retryResults[itemId] || [];
    return {
      itemId,
      firstTryCorrect: !failed,
      revealedThai: s.revealed.includes(itemId),
      retryCorrect: failed && results.length > 0 && results.every(Boolean),
    };
  });
}

export function isArrangeCorrect(chosen, answerEn) {
  return chosen.join(' ') === answerEn;
}

// Applies a finished round to PlayerData. Pure: returns a new object, never mutates `data`.
// - each item's card is graded ONCE (retries do not grade again); unseen items get a new card;
// - recentAnswers gets one entry per ITEM = its firstTryCorrect (this is what tierScore reads as accuracy);
// - exactly one RoundRecord per date: if `today` already has one, keep the one with more points (as merge does).
export function finishRound(data, state, items, today, nowMs) {
  const known = new Set(items.map((it) => it.id));
  const outs = outcomes(state).filter((o) => known.has(o.itemId));
  let next = { ...data, cards: { ...data.cards } };
  for (const o of outs) {
    next.cards[o.itemId] = gradeCard(
      data.cards[o.itemId] ?? null,
      { firstTryCorrect: o.firstTryCorrect, revealedThai: o.revealedThai },
      today,
      nowMs,
    );
    next = pushAnswer(next, o.firstTryCorrect);
  }
  const record = {
    date: today,
    items: outs.length,
    firstTry: outs.filter((o) => o.firstTryCorrect).length,
    points: pointsForRound(outs),
  };
  const old = data.rounds.find((r) => r.date === today);
  let rounds;
  if (!old) {
    // keep rounds sorted ascending by date even when the device clock went backwards
    const at = data.rounds.findIndex((r) => r.date > today);
    rounds = at === -1 ? [...data.rounds, record] : [...data.rounds.slice(0, at), record, ...data.rounds.slice(at)];
  } else rounds = data.rounds.map((r) => (r === old && record.points > old.points ? record : r));
  const withRounds = { ...next, rounds, updatedAt: nowMs };
  // Tier never drops: remember the highest tier index reached. The index is computed WITHOUT the stored
  // high-water so that this explicit max (not tierInfo's own) is what keeps the field from lowering.
  const reached = tierInfo({ ...withRounds, tierHighWater: 0 }).index;
  const tierHighWater = Math.max(data.tierHighWater ?? 0, reached);
  return { ...withRounds, tierHighWater };
}

// True when a round is already recorded for a date after `today` (the device clock was moved back).
export function hasFutureRound(data, today) {
  return data.rounds.some((r) => r.date > today);
}

// Double-tap guard: a "next" press this soon after the task changed is the second half of a double tap.
export const NEXT_GUARD_MS = 350;
export const tooSoon = (lastChangeAt, now) => now - lastChangeAt < NEXT_GUARD_MS;
