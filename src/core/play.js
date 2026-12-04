// Fun-mode grading and the daily points cap. Pure: nothing here mutates its input.
import { gradeCard } from './srs.js';
import { pushAnswer } from './playerdata.js';

export const FUN_DAILY_CAP = 200;

// Wrong -> same as v1 wrong (always). Correct -> counters only unless the card is new or due (card.due <= today),
// and never twice on one day (promotedOn). A promoting correct is v1 correct (no reveal) with promotedOn = today.
export function gradeFromPlay(card, correct, today, nowMs) {
  if (!correct) return gradeCard(card, { firstTryCorrect: false, revealedThai: false }, today, nowMs);
  if (card && (card.promotedOn === today || !(card.due <= today))) {
    return { ...card, seen: card.seen + 1, correct: card.correct + 1, updatedAt: nowMs };
  }
  return { ...gradeCard(card, { firstTryCorrect: true, revealedThai: false }, today, nowMs), promotedOn: today };
}

// Per-item verdict: an item is correct only if EVERY answer to it was correct.
const verdictByItem = (answers) => {
  const v = new Map();
  for (const a of answers) v.set(a.itemId, (v.get(a.itemId) ?? true) && a.correct === true);
  return v;
};
const countTrue = (m) => [...m.values()].filter(Boolean).length;

const clean = (x) => (Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0);
// nowMs is REQUIRED on the mutators below (callers pass a Date.now()-derived value) so merges see the change.
const needNow = (nowMs) => {
  if (!Number.isFinite(nowMs)) throw new TypeError('nowMs must be a finite number');
};

// round(5 * correct / total) trues then falses; total 0 -> unchanged. Keeps the newest 50.
export function pushPlayAccuracy(d, correct, total, nowMs) {
  needNow(nowMs);
  if (!(total > 0)) return d;
  const c = Number.isFinite(correct) ? Math.max(0, Math.min(correct, total)) : 0;
  const trues = Math.round((5 * c) / total);
  let next = d;
  for (let i = 0; i < 5; i++) next = pushAnswer(next, i < trues);
  return { ...next, updatedAt: nowMs };
}

// One record per date|mode, sorted by date then mode. Awards min(rawPoints, cap - already awarded today), never < 0.
// Also returns raw = the cleaned rawPoints before the cap, so screens never re-derive the formula.
export function recordPlay(d, mode, date, score, rawPoints, nowMs) {
  needNow(nowMs);
  score = clean(score);
  rawPoints = clean(rawPoints);
  const already = d.plays.filter((p) => p.date === date).reduce((t, p) => t + p.points, 0);
  const awarded = Math.max(0, Math.min(rawPoints, FUN_DAILY_CAP - already));
  const old = d.plays.find((p) => p.date === date && p.mode === mode);
  const rec = old
    ? { ...old, plays: old.plays + 1, best: Math.max(old.best, score), points: old.points + awarded }
    : { date, mode, plays: 1, best: score, points: awarded };
  const rest = d.plays.filter((p) => p !== old);
  const plays = [...rest, rec].sort((a, b) => (a.date === b.date ? (a.mode < b.mode ? -1 : a.mode > b.mode ? 1 : 0) : a.date < b.date ? -1 : 1));
  return { data: { ...d, plays, updatedAt: nowMs }, awarded, raw: rawPoints };
}

// finishArcade / finishPairs / finishFalling return { data, awarded, raw } (awarded = points actually granted, after the daily cap).
// They also work on a PARTIAL run (quit midway); callers skip them when nothing was answered.
// Apply a finished arcade run (core/arcade.js result()). An item counts as correct only if EVERY answer
// to it in this run was correct; each distinct item is graded once. Rounds and streak stay untouched.
export function finishArcade(d, result, today, nowMs) {
  needNow(nowMs);
  const answers = Array.isArray(result && result.answers) ? result.answers : [];
  const verdict = verdictByItem(answers);
  const cards = { ...d.cards };
  for (const [id, ok] of verdict) cards[id] = gradeFromPlay(d.cards[id], ok, today, nowMs);
  const correct = answers.filter((a) => a.correct === true).length;
  let next = pushPlayAccuracy({ ...d, cards, updatedAt: nowMs }, correct, answers.length, nowMs);
  const score = clean(result && result.score);
  return recordPlay(next, 'arcade', today, score, Math.round(score / 10), nowMs);
}

// Apply a finished pairs board (core/pairs.js boardResult()). Each word is graded once: clean = never in a mismatch.
// score = (6 - unclean words) x 10 (0-60); points = score / 2 rounded.
export function finishPairs(d, result, today, nowMs) {
  needNow(nowMs);
  const perWord = Array.isArray(result && result.perWord) ? result.perWord : [];
  const cards = { ...d.cards };
  for (const w of perWord) cards[w.wordId] = gradeFromPlay(d.cards[w.wordId], w.clean === true, today, nowMs);
  const cleanCount = perWord.filter((w) => w.clean === true).length;
  let next = pushPlayAccuracy({ ...d, cards, updatedAt: nowMs }, cleanCount, perWord.length, nowMs);
  const score = cleanCount * 10;
  return recordPlay(next, 'pairs', today, score, Math.round(score / 2), nowMs);
}

// Apply a finished falling run (core/falling.js result()). Each distinct word is graded once: correct only if it was
// caught and never missed in this run. Points = caught x 5 (daily cap applies).
export function finishFalling(d, result, today, nowMs) {
  needNow(nowMs);
  const caughtIds = Array.isArray(result && result.caughtIds) ? result.caughtIds : [];
  const missedIds = Array.isArray(result && result.missedIds) ? result.missedIds : [];
  const cards = { ...d.cards };
  const verdict = new Map();
  for (const id of caughtIds) verdict.set(id, true);
  for (const id of missedIds) verdict.set(id, false);
  for (const [id, ok] of verdict) cards[id] = gradeFromPlay(d.cards[id], ok, today, nowMs);
  const caught = clean(result && result.caught);
  let next = pushPlayAccuracy({ ...d, cards, updatedAt: nowMs }, countTrue(verdict), verdict.size, nowMs);
  return recordPlay(next, 'falling', today, caught, caught * 5, nowMs);
}

// Apply a finished (or quit) Survival run (core/survival.js result()). Each distinct item is graded once: correct only if
// EVERY answer to it in the run was correct (same rule as arcade). Points = correct x 2 (daily cap applies); the play
// record's score is the stage reached; survival.bestStage keeps the max and survival.runs counts the run.
// Zero answers -> data unchanged, awarded 0. Rounds and streak are never touched.
export function finishSurvival(d, result, today, nowMs) {
  needNow(nowMs);
  const answers = Array.isArray(result && result.answers) ? result.answers : [];
  if (!answers.length) return { data: d, awarded: 0, raw: 0 };
  const verdict = verdictByItem(answers);
  const cards = { ...d.cards };
  for (const [id, ok] of verdict) cards[id] = gradeFromPlay(d.cards[id], ok, today, nowMs);
  const stage = Math.max(1, clean(result && result.stage));
  const correct = answers.filter((a) => a.correct === true).length;
  const base = d.survival ?? { bestStage: 0, runs: 0 };
  let next = pushPlayAccuracy({ ...d, cards, updatedAt: nowMs }, countTrue(verdict), verdict.size, nowMs);
  next = { ...next, survival: { bestStage: Math.max(base.bestStage, stage), runs: base.runs + 1 }, updatedAt: nowMs };
  return recordPlay(next, 'survival', today, stage, correct * 2, nowMs);
}
