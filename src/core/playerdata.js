const MAX_RECENT = 50;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function createPlayerData(id, nowMs) {
  return {
    schema: 3,
    id,
    nickname: '',
    updatedAt: nowMs,
    placement: null,
    tierHighWater: 0,
    cards: {},
    rounds: [],
    plays: [],
    recentAnswers: [],
    settings: { rate: 'normal', sfx: null },
    survival: { bestStage: 0, runs: 0 },
    dialogues: {},
  };
}

// New data with the speech speed changed; bumps updatedAt so merges keep the change.
export function setRate(d, rate, nowMs) {
  return { ...d, settings: { ...d.settings, rate }, updatedAt: nowMs };
}

// New data with sound effects on (true), off (false) or following the device default (null).
export function setSfx(d, sfx, nowMs) {
  return { ...d, settings: { ...d.settings, sfx }, updatedAt: nowMs };
}

export function totalPoints(d) {
  const sum = (a) => (Array.isArray(a) ? a.reduce((t, r) => t + r.points, 0) : 0);
  return sum(d.rounds) + sum(d.plays);
}

// Upgrades any older schema to 3 (1 -> 2 adds plays and settings.sfx; 2 -> 3 adds survival and dialogues).
// Schema 3 passes through; anything else (unknown or newer) is null, never guessed at.
export function migrate(x) {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null;
  if (x.schema === 3) return x;
  let y = x;
  if (y.schema === 1) {
    const settings = typeof y.settings === 'object' && y.settings !== null && !Array.isArray(y.settings) ? y.settings : null;
    if (settings === null) return null;
    y = { ...y, schema: 2, plays: [], settings: { ...settings, sfx: null } };
  }
  if (y.schema !== 2) return null;
  return { ...y, schema: 3, survival: { bestStage: 0, runs: 0 }, dialogues: {} };
}

// Share of true answers in a recentAnswers window, or null when there are none.
export const recentAccuracy = (answers) => (Array.isArray(answers) && answers.length ? answers.filter((a) => a === true).length / answers.length : null);

export function pushAnswer(d, correct) {
  return { ...d, recentAnswers: [...d.recentAnswers, correct].slice(-MAX_RECENT) };
}

const isObj = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;
const isDate = (x) => {
  if (typeof x !== 'string' || !DATE_RE.test(x)) return false;
  const [y, m, d] = x.split('-').map(Number);
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d); // round-trip: 2026-02-30 would roll over to March
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const isCount = (x) => Number.isInteger(x) && x >= 0;
const fail = (reason) => ({ ok: false, reason });

export const MODES = ['arcade', 'pairs', 'falling', 'survival', 'dialogue', 'story'];

export function validatePlayerData(input) {
  if (!isObj(input)) return fail('not an object');
  if (input.schema !== 1 && input.schema !== 2 && input.schema !== 3) return fail('unsupported schema');
  const x = migrate(input);
  if (x === null) return fail('bad settings');
  if (typeof x.id !== 'string' || x.id === '') return fail('bad id');
  if (typeof x.nickname !== 'string') return fail('bad nickname');
  if (!isNum(x.updatedAt)) return fail('bad updatedAt');
  if (x.placement !== null) {
    if (!isObj(x.placement) || !isInt(x.placement.level, 1, 5) || !isNum(x.placement.takenAt)) {
      return fail('bad placement');
    }
  }
  if (!isInt(x.tierHighWater, 0, 4)) return fail('bad tierHighWater');
  if (!isObj(x.cards)) return fail('bad cards');
  for (const [k, c] of Object.entries(x.cards)) {
    if (k === '__proto__') return fail('bad card __proto__');
    if (!isObj(c)) return fail(`bad card ${k}`);
    if (!isInt(c.box, 0, 5)) return fail(`bad box for ${k}`);
    if (!isDate(c.due)) return fail(`bad due for ${k}`);
    for (const f of ['seen', 'correct', 'revealed', 'updatedAt']) {
      if (!isNum(c[f]) || c[f] < 0) return fail(`bad ${f} for ${k}`);
    }
    if (c.promotedOn !== undefined && !isDate(c.promotedOn)) return fail(`bad promotedOn for ${k}`);
  }
  if (!Array.isArray(x.rounds)) return fail('bad rounds');
  const dates = new Set();
  for (const r of x.rounds) {
    if (!isObj(r) || !isDate(r.date) || !isCount(r.items) || !isCount(r.firstTry) || !isCount(r.points) ||
        r.firstTry > r.items) {
      return fail('bad round');
    }
    if (dates.has(r.date)) return fail('duplicate round date');
    dates.add(r.date);
  }
  if (!Array.isArray(x.plays)) return fail('bad plays');
  const keys = new Set();
  for (const p of x.plays) {
    if (!isObj(p) || !isDate(p.date) || !MODES.includes(p.mode) || !isCount(p.plays) || !isCount(p.best) ||
        !isCount(p.points)) {
      return fail('bad play');
    }
    const key = `${p.date}|${p.mode}`;
    if (keys.has(key)) return fail('duplicate play');
    keys.add(key);
  }
  if (!Array.isArray(x.recentAnswers) || x.recentAnswers.length > MAX_RECENT ||
      !x.recentAnswers.every((a) => typeof a === 'boolean')) {
    return fail('bad recentAnswers');
  }
  if (!isObj(x.settings) || (x.settings.rate !== 'slow' && x.settings.rate !== 'normal') ||
      (x.settings.sfx !== null && typeof x.settings.sfx !== 'boolean')) {
    return fail('bad settings');
  }
  if (!isObj(x.survival) || !isCount(x.survival.bestStage) || !isCount(x.survival.runs)) return fail('bad survival');
  if (!isObj(x.dialogues)) return fail('bad dialogues');
  for (const [k, e] of Object.entries(x.dialogues)) {
    if (k === '' || k === '__proto__' || !isObj(e) || !isNum(e.best) || e.best < 0 || e.best > 1 || !isCount(e.plays) ||
        !isNum(e.updatedAt) || e.updatedAt < 0) {
      return fail(`bad dialogue ${k}`);
    }
  }
  return { ok: true, data: x };
}
