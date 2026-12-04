// Story rules: stars, station unlocking, line progress and mission bonuses.
// Pure functions. Station order comes from the story map (line order, then station order).
// A station is passed when PlayerData.dialogues[dialogueId].best >= PASS_AT.
// Unlock state is recomputed from data on every call; nothing here throws on odd input.
export const PASS_AT = 0.6;
export const LINES = 4;
export const STATIONS_PER_LINE = 5;
export const STATIONS = LINES * STATIONS_PER_LINE;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function stars(best) {
  if (typeof best !== 'number' || !(best >= PASS_AT)) return 0;
  if (best >= 1) return 3;
  return best >= 0.8 ? 2 : 1;
}

export function bestOf(d, dialogueId) {
  const m = d && d.dialogues;
  if (!m || typeof m !== 'object' || !hasOwn(m, dialogueId)) return 0;
  const e = m[dialogueId];
  return e && typeof e.best === 'number' ? e.best : 0;
}
export const lineStars = (d, line) => (line && Array.isArray(line.stations) ? line.stations : []).reduce((n, s) => n + stars(bestOf(d, s.dialogueId)), 0);
const isPassed = (d, dialogueId) => stars(bestOf(d, dialogueId)) > 0;

export function stationOf(map, id) {
  for (const l of (map && Array.isArray(map.lines) ? map.lines : [])) {
    for (const s of (l && Array.isArray(l.stations) ? l.stations : [])) if (s.id === id) return { ...s, line: l.id, lineName: l.name, color: l.color };
  }
  return null;
}

function flat(map) {
  const lines = map && Array.isArray(map.lines) ? map.lines : [];
  const out = [];
  for (const l of lines) {
    for (const s of (l && Array.isArray(l.stations) ? l.stations : [])) out.push({ line: l.id, ...s });
  }
  return out;
}

export function stationStates(d, map, dialogues) {
  const known = new Set((Array.isArray(dialogues) ? dialogues : []).map((x) => x && x.id));
  const out = {};
  let open = true; // still inside the contiguous run of done stations
  let nowGiven = false;
  for (const s of flat(map)) {
    if (!open || !known.has(s.dialogueId)) { open = false; out[s.id] = 'locked'; continue; }
    if (isPassed(d, s.dialogueId)) out[s.id] = 'done';
    else { out[s.id] = nowGiven ? 'locked' : 'now'; nowGiven = true; open = false; }
  }
  return out;
}

export function currentStation(d, map, dialogues) {
  const st = stationStates(d, map, dialogues);
  const id = Object.keys(st).find((k) => st[k] === 'now');
  return id === undefined ? null : id;
}

export function lineProgress(d, map, dialogues) {
  const st = stationStates(d, map, dialogues);
  const lines = map && Array.isArray(map.lines) ? map.lines : [];
  return lines.map((l) => ({
    line: l.id,
    done: (l.stations || []).filter((s) => st[s.id] === 'done').length,
    total: STATIONS_PER_LINE,
  }));
}

// 'story-complete' only when nothing is current AND all 20 stations are done (not just blocked).
export function storyRoute(d, map, dialogues) {
  const st = stationStates(d, map, dialogues);
  const vals = Object.values(st);
  return vals.length === STATIONS && vals.every((v) => v === 'done') ? 'story-complete' : 'map';
}

// +30 per station newly passed, +100 per line newly fully passed. Replays give 0.
export function missionBonus(before, after, map) {
  const lines = map && Array.isArray(map.lines) ? map.lines : [];
  let sum = 0;
  for (const l of lines) {
    const sts = Array.isArray(l && l.stations) ? l.stations : [];
    let wasAll = sts.length > 0, isAll = sts.length > 0;
    for (const s of sts) {
      const b = isPassed(before, s.dialogueId), a = isPassed(after, s.dialogueId);
      if (a && !b) sum += 30;
      wasAll = wasAll && b; isAll = isAll && a;
    }
    if (isAll && !wasAll) sum += 100;
  }
  return sum;
}

// Phone bottom bar: which station the bar acts on, for the line being SHOWN.
// Returns { station, action: 'start' | 'replay' | 'locked' } (station is null when locked on a line with nothing to act on).
// The selected station wins only when it is on the shown line; otherwise the shown line's own current station starts,
// a fully done line replays its last station, and anything else stays locked. Never a station of another line.
export function barTarget(states, map, shownLineId, selectedId) {
  const line = map && Array.isArray(map.lines) ? map.lines.find((l) => l.id === shownLineId) : null;
  if (!line) return { station: null, action: 'locked' };
  const st = (id) => (Object.hasOwn(states || {}, id) ? states[id] : 'locked');
  const sel = selectedId ? line.stations.find((x) => x.id === selectedId) : null;
  const pick = sel || line.stations.find((x) => st(x.id) === 'now') || [...line.stations].reverse().find((x) => st(x.id) === 'done') || null;
  if (!pick) return { station: null, action: 'locked' };
  const state = st(pick.id);
  return { station: pick, action: state === 'now' ? 'start' : state === 'done' ? 'replay' : 'locked' };
}
