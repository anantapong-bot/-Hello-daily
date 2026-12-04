import { compareDates } from './dates.js';
import { shuffle } from './random.js';

const ROUND_SIZE = 10;

export function newCountFor(recentAccuracy) {
  if (recentAccuracy == null) return 4;
  if (recentAccuracy >= 0.9) return 6;
  if (recentAccuracy <= 0.6) return 2;
  return 4;
}

const byDueThenBox = (cards) => (a, b) =>
  compareDates(cards[a].due, cards[b].due) || cards[a].box - cards[b].box;

export function pickRound({ cards, items, today, recentAccuracy, rng = Math.random }) {
  const unseen = items.filter((it) => !cards[it.id]).map((it) => it.id);
  const seen = items.filter((it) => cards[it.id]).map((it) => it.id);
  const cmp = byDueThenBox(cards);
  const due = seen.filter((id) => compareDates(cards[id].due, today) <= 0).sort(cmp);
  const notDue = seen.filter((id) => compareDates(cards[id].due, today) > 0).sort(cmp);

  // Cap new cards by the review backlog so reviews cannot pile up: 10+ due -> 2 new + 8 review.
  const n = Math.min(newCountFor(recentAccuracy), Math.max(2, ROUND_SIZE - due.length));
  const picked = [...unseen.slice(0, n), ...due.slice(0, ROUND_SIZE - n)];
  for (const id of [...unseen.slice(n), ...due.slice(ROUND_SIZE - n), ...notDue]) {
    if (picked.length >= ROUND_SIZE) break;
    picked.push(id);
  }
  return shuffle(picked, rng);
}
