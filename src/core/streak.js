import { addDays, weekStart } from './dates.js';

// Gentle streak: one missed day per Mon-Sun week is forgiven (a "rest day").
export function computeStreak(playedDates, today) {
  const played = new Set(playedDates.filter((d) => d <= today));
  if (played.size === 0) return { count: 0, todayDone: false, restDays: [] };

  const oldest = [...played].sort()[0];
  const todayDone = played.has(today);
  let cur = todayDone ? today : addDays(today, -1);
  let count = 0;
  const restDays = [];
  let pending = []; // gaps not yet confirmed by an older played day
  const gapWeeks = new Set();

  while (cur >= oldest) {
    if (played.has(cur)) {
      count++;
      restDays.push(...pending);
      pending = [];
    } else {
      const w = weekStart(cur);
      if (gapWeeks.has(w)) break;
      gapWeeks.add(w);
      pending.push(cur);
    }
    cur = addDays(cur, -1);
  }
  return { count, todayDone, restDays: restDays.sort() };
}
