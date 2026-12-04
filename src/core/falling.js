// Falling-words rules: pure and immutable. Time comes only from the nowMs the caller passes in;
// the rng is a seeded () => [0,1) function and the only source of randomness. Board is 0 (top) to 100 (bottom).
// FallingState: { words:[{id,en,th,emoji,x,y}], pool:[VocabItem], lives, level, caught, caughtIds, missed, missedIds,
//   clock (ms of play, dt clamped), lastMs, nextSpawn (clock ms), over, rng }
export const LIVES = 3;
export const WORDS_PER_LEVEL = 5;
export const MAX_DT_MS = 250; // a tab that slept for minutes must not cost all lives at once
export const MIN_WORDS = 3;
const SPAWN_GAP_MS = 2600;
const QUICK_GAP_MS = 400; // next word after the screen emptied
const COLUMNS = [14, 28, 42, 56, 70, 82]; // keep wide words ('excuse me') inside the board
export const BOARD_PX = 420; // speedFor is in px/s on a board this tall
export const UNITS_PER_PX = 100 / BOARD_PX;

export const speedFor = (level) => 40 + 6 * level;
export const maxOnScreen = (level) => Math.min(2 + Math.floor((level - 1) / 2), 4);
const levelFor = (caught) => 1 + Math.floor(caught / WORDS_PER_LEVEL);
const norm = (t) => String(t).trim().toLowerCase().replace(/\s+/g, ' ');

function spawn(s) {
  const onScreen = new Set(s.words.map((w) => norm(w.en)));
  const live = [...onScreen];
  const clash = (w) => { const e = norm(w.en); return live.some((o) => o.startsWith(e) || e.startsWith(o)); };
  const avail = s.pool.filter((w) => !onScreen.has(norm(w.en)));
  const free = avail.some((w) => !clash(w)) ? avail.filter((w) => !clash(w)) : avail; // prefix pairs only as a last resort
  if (!free.length) return s;
  const last = s.words.length ? null : s.lastEn;
  const choices = free.length > 1 && last ? free.filter((w) => norm(w.en) !== last) : free;
  const pick = choices[Math.min(choices.length - 1, Math.floor(s.rng() * choices.length))];
  const busy = new Set(s.words.filter((w) => w.y < 35).map((w) => w.x));
  const cols = COLUMNS.filter((c) => !busy.has(c));
  const src = cols.length ? cols : COLUMNS;
  const x = src[Math.min(src.length - 1, Math.floor(s.rng() * src.length))];
  return {
    ...s,
    words: [...s.words, { id: pick.id, en: pick.en, th: pick.th, emoji: pick.emoji, x, y: 0 }],
    nextSpawn: s.clock + SPAWN_GAP_MS,
  };
}

export function createFalling(words, rng, nowMs) {
  const seen = new Set();
  const pool = [];
  for (const w of Array.isArray(words) ? words : []) {
    if (!w || typeof w.en !== 'string' || !norm(w.en) || seen.has(norm(w.en))) continue;
    seen.add(norm(w.en));
    pool.push(w);
  }
  const base = {
    words: [], pool, lives: LIVES, level: 1, caught: 0, caughtIds: [], missed: [], missedIds: [],
    clock: 0, lastMs: Number.isFinite(nowMs) ? nowMs : 0, nextSpawn: 0, over: pool.length < MIN_WORDS, lastEn: null, rng,
  };
  return base.over ? base : spawn(base);
}

// Resume after a pause: restart the clock reference so the paused time is not counted.
export const resume = (s, nowMs) => (Number.isFinite(nowMs) ? { ...s, lastMs: nowMs } : s);

export const isOver = (s) => s.over === true;

export function tick(s, nowMs) {
  if (s.over || !Number.isFinite(nowMs)) return s;
  const dt = Math.max(0, Math.min(MAX_DT_MS, nowMs - s.lastMs));
  let cur = { ...s, lastMs: nowMs, clock: s.clock + dt };
  const dy = (speedFor(cur.level) * UNITS_PER_PX * dt) / 1000;
  const moved = cur.words.map((w) => ({ ...w, y: w.y + dy }));
  const fell = moved.filter((w) => w.y >= 100);
  cur.words = moved.filter((w) => w.y < 100);
  if (fell.length) {
    cur.lives = Math.max(0, cur.lives - fell.length);
    cur.missed = [...cur.missed];
    cur.missedIds = [...cur.missedIds];
    for (const w of fell) {
      if (!cur.missed.includes(w.en)) cur.missed.push(w.en);
      if (!cur.missedIds.includes(w.id)) cur.missedIds.push(w.id);
    }
    if (cur.lives <= 0) return { ...cur, words: [], over: true };
  }
  if (cur.words.length < maxOnScreen(cur.level) && cur.clock >= cur.nextSpawn) cur = spawn(cur);
  return cur;
}

// Ascii only: a Thai keyboard layout can never match (and never throws).
export function type(s, text) {
  if (s.over || typeof text !== 'string' || /[^\x20-\x7e]/.test(text)) return s;
  const t = norm(text);
  if (!t) return s;
  let hit = -1;
  s.words.forEach((w, i) => { if (norm(w.en) === t && (hit < 0 || w.y > s.words[hit].y)) hit = i; });
  if (hit < 0) return s;
  const w = s.words[hit];
  const caught = s.caught + 1;
  const words = s.words.filter((_, i) => i !== hit);
  return {
    ...s, words, caught, level: levelFor(caught), caughtIds: [...s.caughtIds, w.id], lastEn: norm(w.en),
    nextSpawn: words.length ? s.nextSpawn : Math.min(s.nextSpawn, s.clock + QUICK_GAP_MS),
  };
}

export const result = (s) => ({
  caught: s.caught, level: s.level, missed: [...s.missed], caughtIds: [...s.caughtIds], missedIds: [...s.missedIds],
});
