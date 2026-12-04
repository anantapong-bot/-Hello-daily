// Short, read-only summary of a player doc, shown on the different-player choice screen so the player can tell which copy is which.
import { totalPoints } from './playerdata.js';

// -> { nickname, points, days, lastDate } ; lastDate is 'YYYY-MM-DD' or null. Never throws; tolerates odd input.
export function summarizeDoc(d) {
  const dates = new Set();
  let last = null;
  const take = (list) => {
    if (!Array.isArray(list)) return;
    for (const r of list) {
      if (r && typeof r.date === 'string') { dates.add(r.date); if (last === null || r.date > last) last = r.date; }
    }
  };
  try { take(d && d.rounds); take(d && d.plays); } catch { /* summary only */ }
  let points = 0;
  try { points = d ? totalPoints(d) : 0; } catch { points = 0; }
  return { nickname: d && typeof d.nickname === 'string' ? d.nickname : '', points: Number.isFinite(points) ? points : 0, days: dates.size, lastDate: last };
}
