// Points, level and weekly summary. Pure; never mutates inputs.
import { totalPoints } from './playerdata.js';
import { weekStart, addDays, todayLocal } from './dates.js';

export function pointsForRound(outcomes) {
  if (!outcomes.length) return 0;
  let p = 20;
  for (const o of outcomes) {
    if (o.firstTryCorrect) p += 10;
    if (o.retryCorrect) p += 5;
  }
  return p;
}

export function levelInfo(input) {
  const points = typeof input === 'object' && input !== null ? totalPoints(input) : input;
  const pts = Number.isFinite(points) && points > 0 ? points : 0;
  const level = Math.floor(Math.sqrt(pts / 100)) + 1;
  return { level, points: pts, next: 100 * level * level };
}

export function levelProgress(points) {
  const lv = levelInfo(points);
  const base = 100 * (lv.level - 1) ** 2;
  return { ...lv, pct: Math.max(0, Math.min(100, Math.round(((lv.points - base) / (lv.next - base)) * 100))) };
}

export function weeklySummary(d, items, today) {
  const start = weekStart(today);
  const end = addDays(start, 6);
  const inWeek = d.rounds.filter((r) => r.date >= start && r.date <= end);
  const total = inWeek.reduce((s, r) => s + r.items, 0);
  const first = inWeek.reduce((s, r) => s + r.firstTry, 0);
  const accuracy = total > 0 ? Math.min(1, Math.max(0, first / total)) : 0;
  const seen = new Set();
  const sentences = [];
  for (const it of items) {
    const c = d.cards[it.id];
    // sentences practised this week: card updated (ms -> local date) within Mon-Sun of `today`
    const day = c && Number.isFinite(c.updatedAt) ? todayLocal(new Date(c.updatedAt)) : null;
    if (c && c.seen > 0 && day !== null && day >= start && day <= end && !seen.has(it.id)) {
      seen.add(it.id);
      sentences.push(it.en);
    }
  }
  return { rounds: inWeek.length, sentences, accuracy };
}
