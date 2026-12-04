// Arcade rules: pure, immutable. Time comes only from the nowMs the caller passes in.
// The rng is a seeded () => [0,1) function and is the only source of randomness.
export const START_SECONDS = 60;
export const MAX_SECONDS = 90;
export const BONUS_SECONDS = 2;
export const PENALTY_SECONDS = 3;
export const MAX_MULTIPLIER = 6;
const BASE_POINTS = 10;

import { shuffle } from './random.js';
export { shuffle };

const norm = (t) => String(t).trim().toLowerCase();

export const multiplierFor = (streak) => Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / 2));

// optionCount 2|3|4 (anything else counts as 4): the item plus optionCount-1 distinct others.
export function makeQuestion(item, pool, kind, rng, optionCount = 4) {
  const want = optionCount === 2 || optionCount === 3 ? optionCount - 1 : 3;
  const seen = new Set([norm(item.en)]);
  const others = [];
  const candidates = [...(item.foils || []), ...(pool || []).map((p) => p.en)];
  for (const c of candidates) {
    if (typeof c !== 'string' || !c.trim()) continue;
    const k = norm(c);
    if (seen.has(k)) continue;
    seen.add(k);
    others.push(c);
    if (others.length === want) break;
  }
  if (others.length < want) return null;
  const options = shuffle([item.en, ...others], rng);
  return { itemId: item.id, kind, options, answer: options.indexOf(item.en) };
}

const kindFor = (n) => (n % 2 === 0 ? 'listen' : 'meaning');

// Pick the next question: never the same item back-to-back when another can be built.
function nextQuestion(learned, lastId, kind, rng) {
  const order = shuffle(learned, rng);
  const preferred = order.filter((it) => it.id !== lastId);
  const fallback = order.filter((it) => it.id === lastId);
  for (const it of [...preferred, ...fallback]) {
    const q = makeQuestion(it, learned, kind, rng);
    if (q) return q;
  }
  return null;
}

export function createArcade(learned, rng) {
  const list = Array.isArray(learned) ? learned : [];
  const question = list.length ? nextQuestion(list, null, kindFor(0), rng) : null;
  return {
    learned: list, rng,
    timeLeft: START_SECONDS, streak: 0, multiplier: 1, score: 0,
    question, kind: kindFor(0), paused: false, over: question === null,
    total: 0, correct: 0, bestCombo: 0, answers: [],
    lastMs: null, lastAnswerMs: null,
  };
}

export const isOver = (s) => s.over || s.timeLeft <= 0;

export function tick(s, nowMs) {
  if (s.paused || isOver(s)) return s;
  if (s.lastMs === null) return { ...s, lastMs: nowMs };
  const elapsed = Math.max(0, nowMs - s.lastMs) / 1000;
  if (elapsed === 0) return s;
  return { ...s, timeLeft: Math.max(0, s.timeLeft - elapsed), lastMs: nowMs };
}

export function answer(s, index, nowMs) {
  if (isOver(s) || s.paused || !s.question) return s;
  if (!Number.isInteger(index) || index < 0 || index > 3) return s;
  if (s.lastAnswerMs === nowMs) return s;
  const t = tick(s, nowMs);
  if (isOver(t)) return { ...t, lastAnswerMs: nowMs };
  const ok = index === t.question.answer;
  const streak = ok ? t.streak + 1 : 0;
  const multiplier = multiplierFor(streak);
  const timeLeft = ok
    ? Math.min(MAX_SECONDS, t.timeLeft + BONUS_SECONDS)
    : Math.max(0, t.timeLeft - PENALTY_SECONDS);
  const total = t.total + 1;
  const kind = kindFor(total);
  const out = {
    ...t, timeLeft, streak, multiplier, kind, total, lastAnswerMs: nowMs,
    score: t.score + (ok ? BASE_POINTS * multiplier : 0),
    correct: t.correct + (ok ? 1 : 0),
    bestCombo: Math.max(t.bestCombo, streak),
    answers: [...t.answers, { itemId: t.question.itemId, correct: ok }],
  };
  if (timeLeft <= 0) return { ...out, question: null };
  const question = nextQuestion(t.learned, t.question.itemId, kind, t.rng);
  return question ? { ...out, question } : { ...out, question: null, over: true };
}

// Optional nowMs: when given, time up to that moment is counted before pausing.
export function pause(s, nowMs) {
  if (s.paused) return s;
  const t = nowMs === undefined ? s : tick(s, nowMs);
  return { ...t, paused: true };
}

export function resume(s, nowMs) {
  if (!s.paused) return s;
  return { ...s, paused: false, lastMs: nowMs };
}

export function result(s) {
  return {
    score: s.score, correct: s.correct, total: s.total, bestCombo: s.bestCombo,
    answers: s.answers.map((a) => ({ ...a })),
  };
}
