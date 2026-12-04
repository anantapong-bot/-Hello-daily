import { FUN_DAILY_CAP } from './play.js';
import { MODES } from './playerdata.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const has = (o, k) => Object.hasOwn(o, k);
// Own-property write that also works for the key '__proto__' (plain assignment would set the prototype).
const put = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });

const str = (x) => JSON.stringify(x);
// Total order on JSON text: the lexicographically greater value wins, so ties resolve the same way in both argument orders.
const greater = (x, y) => (str(y) > str(x) ? y : x);

// Fields merge() decides one by one; everything else (nickname, settings, id...) comes from the newer doc.
const OWN_RULE = new Set(['schema', 'cards', 'rounds', 'plays', 'survival', 'dialogues', 'tierHighWater', 'updatedAt', 'placement', 'recentAnswers']);
const scalars = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => !OWN_RULE.has(k)));
const newerDoc = (a, b) => (a.updatedAt !== b.updatedAt ? (b.updatedAt > a.updatedAt ? b : a) : str(scalars(b)) > str(scalars(a)) ? b : a);

const betterPlacement = (x, y) => {
  if (!x || !y) return x ?? y ?? null;
  if (x.level !== y.level) return y.level > x.level ? y : x;
  if (x.takenAt !== y.takenAt) return y.takenAt > x.takenAt ? y : x;
  return greater(x, y);
};

// Every answer push also grades cards with the same nowMs, so the newest card updatedAt dates the latest answers.
const lastActivity = (d) => Object.values(d.cards ?? {}).reduce((m, c) => (c.updatedAt > m ? c.updatedAt : m), -1);
// Key: latest activity, then the longer array (an extended array beats its prefix), then JSON text. Total order, so associative.
const recentFrom = (a, b) => {
  const ka = lastActivity(a), kb = lastActivity(b);
  if (ka !== kb) return kb > ka ? b : a;
  if (a.recentAnswers.length !== b.recentAnswers.length) return b.recentAnswers.length > a.recentAnswers.length ? b : a;
  return str(b.recentAnswers) > str(a.recentAnswers) ? b : a;
};

// Fun points are capped per date across all modes (see recordPlay); a merge of two capped docs can exceed it.
// Reduce later modes first, in the fixed MODES order, keeping plays/best untouched.
const clampDailyPoints = (plays) => {
  const used = new Map();
  return plays.map((p) => {
    const room = Math.max(0, FUN_DAILY_CAP - (used.get(p.date) ?? 0));
    const points = Math.min(p.points, room);
    used.set(p.date, (used.get(p.date) ?? 0) + points);
    return points === p.points ? p : { ...p, points };
  });
};

export function mergePlayerData(a, b) {
  if (a.id !== b.id) throw new Error('cannot merge different players');
  const newer = newerDoc(a, b);

  const cards = {};
  for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const ca = has(a.cards, id) ? a.cards[id] : undefined;
    const cb = has(b.cards, id) ? b.cards[id] : undefined;
    put(cards, id, copy(!cb ? ca : !ca ? cb : ca.updatedAt !== cb.updatedAt ? (cb.updatedAt > ca.updatedAt ? cb : ca) : greater(ca, cb)));
  }

  const byDate = new Map();
  for (const r of [...a.rounds, ...b.rounds]) {
    const cur = byDate.get(r.date);
    if (!cur || r.points > cur.points || (r.points === cur.points && greater(cur, r) === r)) byDate.set(r.date, r);
  }
  const rounds = [...byDate.values()].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)).map(copy);

  const byKey = new Map();
  for (const p of [...(a.plays ?? []), ...(b.plays ?? [])]) {
    const k = `${p.date}|${p.mode}`;
    const cur = byKey.get(k);
    if (!cur) byKey.set(k, p);
    else {
      const win = p.points !== cur.points ? (p.points > cur.points ? p : cur) : greater(cur, p);
      byKey.set(k, { ...win, best: Math.max(p.best, cur.best), plays: Math.max(p.plays, cur.plays) });
    }
  }
  const byModeOrder = [...byKey.values()].sort((x, y) => (x.date !== y.date ? (x.date < y.date ? -1 : 1) : MODES.indexOf(x.mode) - MODES.indexOf(y.mode)));
  // Stored order matches recordPlay: date, then mode name.
  const plays = clampDailyPoints(byModeOrder).sort((x, y) => (x.date + x.mode < y.date + y.mode ? -1 : 1)).map(copy);

  const sa = a.survival ?? { bestStage: 0, runs: 0 };
  const sb = b.survival ?? { bestStage: 0, runs: 0 };
  const survival = { bestStage: Math.max(sa.bestStage, sb.bestStage), runs: Math.max(sa.runs, sb.runs) };

  // Per dialogue: the best score is never lost, even when the older entry holds it.
  const da = a.dialogues ?? {};
  const db = b.dialogues ?? {};
  const dialogues = {};
  for (const id of new Set([...Object.keys(da), ...Object.keys(db)])) {
    const x = has(da, id) ? da[id] : undefined;
    const y = has(db, id) ? db[id] : undefined;
    put(dialogues, id, x && y
      ? { best: Math.max(x.best, y.best), plays: Math.max(x.plays, y.plays), updatedAt: Math.max(x.updatedAt, y.updatedAt) }
      : copy(x ?? y));
  }

  return {
    ...copy(newer),
    schema: 3,
    survival,
    dialogues,
    cards,
    rounds,
    plays,
    placement: copy(betterPlacement(a.placement ?? null, b.placement ?? null)),
    recentAnswers: copy(recentFrom(a, b).recentAnswers),
    tierHighWater: Math.max(a.tierHighWater, b.tierHighWater),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}
