// Dev-only helpers: load a fixture and shift its fixed dates so "today" makes sense.
// The anchor is NOT stored in the fixture: callers use newestRoundDate(data) as the anchor.
const DAY = 86400000;
const toUtc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export const isSeedName = (n) => typeof n === 'string' && /^[a-z0-9-]+$/.test(n);

export function newestRoundDate(data) {
  return data.rounds.reduce((m, r) => (m === null || r.date > m ? r.date : m), null);
}

// Pure: returns a copy with every round date and card due date moved so anchorDate becomes targetDate.
export function shiftDates(data, anchorDate, targetDate) {
  const days = Math.round((toUtc(targetDate) - toUtc(anchorDate)) / DAY);
  const mv = (s) => fromUtc(toUtc(s) + days * DAY);
  const cards = {};
  for (const [k, c] of Object.entries(data.cards)) cards[k] = { ...c, due: mv(c.due), updatedAt: c.updatedAt + days * DAY }; // updatedAt moves too (weekly list)
  return { ...data, cards, rounds: data.rounds.map((r) => ({ ...r, date: mv(r.date) })) };
}
