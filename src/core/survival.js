// Survival rules: pure, immutable, JSON-serialisable.
// SurvivalState holds NO rng and NO item objects (only ids), so it can be saved as-is. The caller passes
// `learned` (the ContentItem list) and `rng` (a seeded () => [0,1) function) on every call that needs them:
//   createSurvival(learned, rng), answer(s, index, learned, rng), nextQuestion(s, learned, rng),
//   restore(text, learned, rng).
import { makeQuestion } from './arcade.js';
import { shuffle } from './random.js';
import { finishSurvival } from './play.js';

export const MAX_HEARTS = 3;
export const STAGE_SIZE = 5;
export const HEART_RUN = 10;
const MIN_CANDIDATES = 4;
const VERSION = 1;
const MAX_ANSWERS = 10000;
const MAX_OPTIONS = 4;

export function stageParams(stage) {
  const s = Number.isInteger(stage) && stage >= 1 ? stage : 1;
  const minWords = Math.min(4 + Math.floor((s - 1) / 3), 7);
  return {
    minWords,
    maxWords: Math.min(minWords + 2, 10),
    rate: Math.min(1 + 0.05 * (s - 1), 1.5),
    options: s <= 4 ? 4 : s <= 8 ? 3 : 2,
    kinds: s <= 5 ? ['listen', 'meaning'] : ['listen'],
  };
}

const wordCount = (it) => String(it.en).trim().split(/\s+/).filter(Boolean).length;

// Items whose length fits the stage window; widen by 1 word each side until >= 4 (or everything is in).
function candidatesFor(learned, p) {
  let k = 0;
  for (;;) {
    const c = learned.filter((it) => {
      const w = wordCount(it);
      return w >= p.minWords - k && w <= p.maxWords + k;
    });
    if (c.length >= MIN_CANDIDATES || c.length === learned.length || k > 200) return c;
    k++;
  }
}

function build(learned, stage, lastId, kind, optionCount, rng) {
  const p = stageParams(stage);
  const inWindow = candidatesFor(learned, p);
  const rest = learned.filter((it) => !inWindow.includes(it));
  const order = [...shuffle(inWindow, rng), ...shuffle(rest, rng)];
  const ordered = [...order.filter((it) => it.id !== lastId), ...order.filter((it) => it.id === lastId)];
  for (const it of ordered) {
    const q = makeQuestion(it, learned, kind, rng, optionCount);
    if (q) return q;
  }
  return null;
}

// Next question for the current state (stage, kind alternation, options). Null when none can be built.
export function nextQuestion(s, learned, rng) {
  const list = Array.isArray(learned) ? learned : [];
  if (!list.length) return null;
  const p = stageParams(s.stage);
  const kind = p.kinds[s.answers.length % p.kinds.length];
  return build(list, s.stage, s.lastId, kind, p.options, rng);
}

export function createSurvival(learned, rng) {
  const base = {
    version: VERSION, hearts: MAX_HEARTS, stage: 1, streakInStage: 0, run: 0, correct: 0,
    answers: [], question: null, lastId: null, over: false,
  };
  const question = nextQuestion(base, learned, rng);
  return question ? { ...base, question } : { ...base, over: true };
}

export const isOver = (s) => s.over;

export function answer(s, index, learned, rng) {
  if (s.over || !s.question) return s;
  if (!Number.isInteger(index) || index < 0 || index >= s.question.options.length) return s;
  const ok = index === s.question.answer;
  const out = {
    ...s,
    lastId: s.question.itemId,
    answers: [...s.answers, { itemId: s.question.itemId, correct: ok }],
  };
  if (ok) {
    out.correct = s.correct + 1;
    out.run = s.run + 1;
    out.streakInStage = s.streakInStage + 1;
    if (out.run % HEART_RUN === 0) out.hearts = Math.min(MAX_HEARTS, s.hearts + 1);
    if (out.streakInStage >= STAGE_SIZE) { out.stage = s.stage + 1; out.streakInStage = 0; }
  } else {
    out.hearts = s.hearts - 1;
    out.run = 0;
    if (out.hearts <= 0) return { ...out, hearts: 0, question: null, over: true };
  }
  const question = nextQuestion(out, learned, rng);
  return question ? { ...out, question } : { ...out, question: null, over: true };
}

export function result(s) {
  return { stage: s.stage, correct: s.correct, answers: s.answers.map((a) => ({ ...a })) };
}

export const serialize = (s) => JSON.stringify(s);

const isInt = (n, min, max = Infinity) => Number.isInteger(n) && n >= min && n <= max;

// Returns the state, or null for bad JSON / other version / wrong shape / any item id not in `learned`.
// (rng is accepted for symmetry with the other calls; a restored state needs none until the next answer.)
export function restore(text, learned, rng) { // eslint-disable-line no-unused-vars
  let s;
  try { s = JSON.parse(text); } catch { return null; }
  if (!s || typeof s !== 'object' || Array.isArray(s) || s.version !== VERSION) return null;
  const byId = new Map((Array.isArray(learned) ? learned : []).map((it) => [it.id, it]));
  if (!isInt(s.hearts, 0, MAX_HEARTS) || !isInt(s.stage, 1) || !isInt(s.streakInStage, 0, STAGE_SIZE - 1)) return null;
  if (!isInt(s.run, 0) || !isInt(s.correct, 0) || typeof s.over !== 'boolean') return null;
  if (s.hearts === 0 && !s.over) return null;
  if (!Array.isArray(s.answers) || s.answers.length > MAX_ANSWERS) return null;
  for (const a of s.answers) {
    if (!a || typeof a.itemId !== 'string' || typeof a.correct !== 'boolean' || !byId.has(a.itemId)) return null;
  }
  if (s.lastId !== null && !(typeof s.lastId === 'string' && byId.has(s.lastId))) return null;
  const q = s.question;
  if (q !== null) {
    if (!q || typeof q !== 'object' || typeof q.itemId !== 'string' || !byId.has(q.itemId)) return null;
    if (q.kind !== 'listen' && q.kind !== 'meaning') return null;
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > MAX_OPTIONS || q.options.some((o) => typeof o !== 'string')) return null;
    if (!isInt(q.answer, 0, q.options.length - 1) || q.options[q.answer] !== byId.get(q.itemId).en) return null;
  } else if (!s.over) return null;
  return {
    version: VERSION, hearts: s.hearts, stage: s.stage, streakInStage: s.streakInStage, run: s.run,
    correct: s.correct, answers: s.answers.map((a) => ({ itemId: a.itemId, correct: a.correct })),
    question: q === null ? null : { itemId: q.itemId, kind: q.kind, options: q.options.slice(), answer: q.answer },
    lastId: s.lastId, over: s.over,
  };
}

// A saved run that already ended (over:true) was never graded (the page closed before the game-over write).
// Grades it once. Returns { data, awarded, result, hearts } or null when the text is not a valid OVER run for `learned`.
// The caller writes `data` and only then clears the saved run.
export function settleSavedRun(data, runText, learned, rng, today, nowMs) {
  const s = restore(runText, learned, rng);
  if (!s || !s.over) return null;
  const res = result(s);
  const r = finishSurvival(data, res, today, nowMs);
  return { data: r.data, awarded: r.awarded, raw: r.raw, result: res, hearts: s.hearts };
}

// Saved run on disk = the run text tagged with the player it belongs to. Untagged (old) or foreign runs read as null.
export const tagRun = (pid, state) => JSON.stringify({ pid, run: serialize(state) });
export function untagRun(text, pid) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (!o || typeof o !== 'object' || typeof pid !== 'string' || o.pid !== pid || typeof o.run !== 'string') return null;
  return o.run;
}
