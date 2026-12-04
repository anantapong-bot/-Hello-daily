// Dialogue engine: pure, immutable, JSON-serialisable.
// DialogueState holds NO rng: startDialogue shuffles every you-turn's options/chips once and stores them.
// Chips are plain strings; duplicates ("to ... to") are fine because an arrange answer is the exact ORDERED list of
// words and is compared as joined text against the answer sentence (isArrangeCorrect).
import { shuffle } from './random.js';
import { isArrangeCorrect } from './round.js';
import { recordPlay } from './play.js';
import { words, structureOk } from './dialogue-rules.js';
import { stationStates, missionBonus, stars, LINES, STATIONS_PER_LINE } from './story.js';

export const ARRANGE_AT = 0.8;
export const UNLOCK_AT = 0.5;

const own = (o, k) => o !== null && typeof o === 'object' && Object.hasOwn(o, k);

// 'arrange' once this dialogue's best score is >= 0.8, else 'choose'.
export function dialogueMode(d, dialogueId) {
  const e = d && own(d.dialogues, dialogueId) ? d.dialogues[dialogueId] : null;
  return e && Number.isFinite(e.best) && e.best >= ARRANGE_AT ? 'arrange' : 'choose';
}

// Returns a new state, or null when `mode` is unknown or the dialogue fails the structural rules.
// State: { mode, turns, prep: {[turnIndex]: {options, answer} | {chips}}, i, phase: 'ask'|'feedback'|'done',
//          picked: boolean|null (result of the current turn once answered), revealed, results: boolean[] }
export function startDialogue(dlg, mode, rng = Math.random) {
  if ((mode !== 'choose' && mode !== 'arrange') || !structureOk(dlg)) return null;
  const turns = dlg.turns.map((x) => (x.who === 'npc'
    ? { who: 'npc', en: x.en, th: x.th }
    : { who: 'you', en: x.en, th: x.th, wrong: [...x.wrong], distractors: [...x.distractors] }));
  const prep = {};
  turns.forEach((x, k) => {
    if (x.who !== 'you') return;
    if (mode === 'choose') {
      const options = shuffle([x.en, ...x.wrong], rng);
      prep[k] = { options, answer: options.indexOf(x.en) };
    } else {
      prep[k] = { chips: shuffle([...words(x.en), ...x.distractors], rng) };
    }
  });
  return { mode, turns, prep, i: 0, phase: 'ask', picked: null, revealed: false, results: [] };
}

// null when done. Else { turn, phase, revealed, correct, options?, chips? } (correct: null until answered).
export function current(s) {
  if (!s || s.phase === 'done') return null;
  const turn = s.turns[s.i];
  const out = { turn, phase: s.phase, revealed: s.revealed, correct: s.phase === 'feedback' ? s.picked : null };
  const p = s.prep[s.i];
  if (p && p.options) out.options = p.options;
  if (p && p.chips) out.chips = p.chips;
  return out;
}

export const isDialogueDone = (s) => s.phase === 'done';

const answered = (s, ok) => ({ ...s, results: [...s.results, ok], picked: ok, phase: 'feedback' });

export function apply(s, e) {
  if (!s || s.phase === 'done' || !e || typeof e !== 'object') return s;
  const turn = s.turns[s.i];
  switch (e.type) {
    case 'next': {
      if (turn.who === 'you' && s.phase === 'ask') return s; // a you turn must be answered first (one attempt)
      const i = s.i + 1;
      if (i >= s.turns.length) return { ...s, phase: 'done', picked: null, revealed: false };
      return { ...s, i, phase: 'ask', picked: null, revealed: false };
    }
    case 'choose': {
      if (s.mode !== 'choose' || turn.who !== 'you' || s.phase !== 'ask') return s;
      const p = s.prep[s.i];
      if (!Number.isInteger(e.index) || e.index < 0 || e.index >= p.options.length) return s;
      return answered(s, e.index === p.answer);
    }
    case 'arrange': {
      if (s.mode !== 'arrange' || turn.who !== 'you' || s.phase !== 'ask') return s;
      if (!Array.isArray(e.words) || !e.words.length || !e.words.every((w) => typeof w === 'string')) return s;
      return answered(s, isArrangeCorrect(e.words, words(turn.en).join(' ')));
    }
    case 'reveal':
      return s.revealed ? s : { ...s, revealed: true };
    default:
      return s;
  }
}

const youTurns = (s) => s.turns.filter((x) => x.who === 'you').length;

// score = first-try correct you turns / ALL you turns (2 decimals). Unanswered turns count as not correct.
export function score(s) {
  const total = youTurns(s);
  const correct = s.results.filter(Boolean).length;
  return { score: total ? Math.round((correct / total) * 100) / 100 : 0, correct, total };
}

// Grades a finished (or quit) dialogue. Zero answered you turns -> { data: d, awarded: 0 }.
// Never touches cards, rounds, streak or recentAnswers (a dialogue is not a sentence-card grade).
// Points = correct x 10 (= round(score x 10 x you turns)), then the shared daily cap inside recordPlay.
export function finishDialogue(d, dlgId, s, today, nowMs, mode = 'dialogue') {
  const { data, awarded, raw } = grade(d, dlgId, s, today, nowMs, mode, null);
  return { data, awarded, raw };
}

// Shared by finishDialogue and finishMission. bonusOf(dataWithEntry) -> extra raw points recorded in the SAME play record.
function grade(d, dlgId, s, today, nowMs, mode, bonusOf) {
  if (!Number.isFinite(nowMs)) throw new TypeError('nowMs must be a finite number');
  if (!s || !s.results.length || typeof dlgId !== 'string' || dlgId === '' || dlgId === '__proto__') return { data: d, awarded: 0, bonus: 0, raw: 0 };
  const sc = score(s);
  const prev = own(d.dialogues, dlgId) ? d.dialogues[dlgId] : null;
  const entry = {
    best: Math.max(prev ? prev.best : 0, sc.score),
    plays: (prev ? prev.plays : 0) + 1,
    updatedAt: nowMs,
  };
  const withEntry = { ...d, dialogues: { ...d.dialogues, [dlgId]: entry } };
  const bonus = bonusOf ? bonusOf(withEntry) : 0;
  const r = recordPlay(d, mode, today, Math.round(sc.score * 100), sc.correct * 10 + bonus, nowMs);
  return { data: { ...r.data, dialogues: withEntry.dialogues, updatedAt: nowMs }, awarded: r.awarded, bonus, raw: r.raw };
}

// A mission = a dialogue played as a story station. Everything is ONE 'story' play record under the shared daily cap:
// the dialogue points plus the one-time station/line bonus (missionBonus). awarded = points actually granted after the cap
// (the bonus is still reported in full even when the cap leaves nothing to pay). newStars = stars of the best score after the play.
// dialogues (optional) = the real loaded list; a station whose dialogue is missing from it is never reported as unlocked.
// unlockedStationId = the station that just became 'now' (locked before), else null.
export function finishMission(d, map, dlg, s, today, nowMs, dialogues) {
  const r = grade(d, dlg.id, s, today, nowMs, 'story', (after) => missionBonus(d, after, map));
  if (r.data === d) return { data: d, awarded: 0, bonus: 0, raw: 0, newStars: 0, unlockedStationId: null };
  const known = Array.isArray(dialogues) ? dialogues : (map && Array.isArray(map.lines) ? map.lines : []).flatMap((l) => (l && Array.isArray(l.stations) ? l.stations : []).map((x) => ({ id: x.dialogueId })));
  const before = stationStates(d, map, known);
  const after = stationStates(r.data, map, known);
  const unlockedStationId = Object.keys(after).find((k) => after[k] === 'now' && before[k] === 'locked') ?? null;
  return { data: r.data, awarded: r.awarded, bonus: r.bonus, raw: r.raw, newStars: stars(r.data.dialogues[dlg.id].best), unlockedStationId };
}

// Practice-list locks: Record<dialogueId, boolean> where TRUE MEANS LOCKED. Within each group (array order) the first
// dialogue is open; each later one is locked until the previous one in the same group has best >= 0.5 (missing = 0).
export function dialogueLocks(data, all) {
  const out = {};
  const prevOf = new Map();
  for (const dl of Array.isArray(all) ? all : []) {
    const prev = prevOf.get(dl.group);
    if (prev === undefined) out[dl.id] = false;
    else {
      const e = own(data && data.dialogues, prev) ? data.dialogues[prev] : null;
      out[dl.id] = !(e && Number.isFinite(e.best) && e.best >= UNLOCK_AT);
    }
    prevOf.set(dl.group, dl.id);
  }
  return out;
}

// Loads content/dialogues-g1..g4.json in order and concatenates them (g1 first, file order kept).
// Throws when a file is missing, not an array, or holds an item without id/group/title/turns, or the ids repeat.
export async function loadDialogues(fetchFn = globalThis.fetch, base = 'content/') {
  const parts = [];
  for (const g of [1, 2, 3, 4]) { // sequential keeps the order obvious
    const res = await fetchFn(`${base}dialogues-g${g}.json`);
    if (!res.ok) throw new Error(`content dialogues g${g}: ${res.status}`);
    const v = await res.json();
    if (!Array.isArray(v)) throw new Error(`content dialogues g${g}: not an array`);
    parts.push(v);
  }
  const all = parts.flat();
  const ids = new Set();
  for (const d of all) {
    if (!d || typeof d.id !== 'string' || !Number.isInteger(d.group) || !d.title || !Array.isArray(d.turns) || ids.has(d.id)) {
      throw new Error('content dialogues: bad item');
    }
    ids.add(d.id);
  }
  if (!all.length) throw new Error('content dialogues: empty');
  return all;
}

// Loads content/story-map.json. Throws when the file is missing or is not 4 lines of 5 stations with string ids/dialogueIds.
export async function loadStoryMap(fetchFn = globalThis.fetch, base = 'content/') {
  const res = await fetchFn(`${base}story-map.json`);
  if (!res.ok) throw new Error(`content story-map: ${res.status}`);
  const m = await res.json();
  const lines = m && Array.isArray(m.lines) ? m.lines : null;
  const ok = lines && lines.length === LINES && lines.every((l) => l && Array.isArray(l.stations) && l.stations.length === STATIONS_PER_LINE
    && l.stations.every((x) => x && typeof x.id === 'string' && typeof x.dialogueId === 'string' && typeof x.label === 'string'));
  if (!ok) throw new Error('content story-map: bad shape');
  return m;
}
