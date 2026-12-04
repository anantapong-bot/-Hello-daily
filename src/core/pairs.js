// Card-matching rules: pure and immutable. The rng is the only source of randomness.
// Board: { words, cards:[{wordId, kind:'en'|'th', removed}], selected:[idx...], pending, moves, missed:[wordId...] }
// Same-kind rule: tapping a second card of the SAME kind (en+en or th+th) just moves the selection to it: no miss, no move.
// `moves` counts only en<->th attempts. Pending-mismatch rule: a mismatch leaves BOTH cards selected with pending = true. The next selectCard (or an
// explicit clearMismatch) first drops that pair, then a selectCard tap is treated as a normal first selection.
import { shuffle } from './random.js';

export const BOARD_WORDS = 6;

export function makeBoard(words, rng) {
  if (!Array.isArray(words) || words.length < BOARD_WORDS) return null;
  const used = words.slice(0, BOARD_WORDS);
  const cards = used.flatMap((w) => [{ wordId: w.id, kind: 'en', removed: false }, { wordId: w.id, kind: 'th', removed: false }]);
  return { words: used, cards: shuffle(cards, rng), selected: [], pending: false, moves: 0, missed: [] };
}

export function clearMismatch(b) {
  return b.pending ? { ...b, selected: [], pending: false } : b;
}

export function selectCard(b, i) {
  let cur = clearMismatch(b);
  const card = cur.cards[i];
  if (!Number.isInteger(i) || !card || card.removed || cur.selected.includes(i)) return cur;
  if (cur.selected.length === 0) return { ...cur, selected: [i] };
  const first = cur.cards[cur.selected[0]];
  if (first.kind === card.kind) return { ...cur, selected: [i] };
  const moves = cur.moves + 1;
  if (first.wordId === card.wordId && first.kind !== card.kind) {
    const cards = cur.cards.map((c, k) => (k === i || k === cur.selected[0] ? { ...c, removed: true } : c));
    return { ...cur, cards, selected: [], moves };
  }
  const missed = [...cur.missed];
  for (const id of [first.wordId, card.wordId]) if (!missed.includes(id)) missed.push(id);
  return { ...cur, selected: [cur.selected[0], i], pending: true, moves, missed };
}

export const isBoardDone = (b) => b.cards.every((c) => c.removed);

export function boardResult(b) {
  return { moves: b.moves, perWord: b.words.map((w) => ({ wordId: w.id, clean: !b.missed.includes(w.id) })) };
}

// Quit midway: only words involved in at least one attempt are graded (a mismatch, or both cards matched).
// Words never touched are left out. perWord may be empty (nothing to record).
export function partialBoardResult(b) {
  const matched = (id) => b.cards.filter((c) => c.wordId === id).every((c) => c.removed);
  const perWord = b.words
    .filter((w) => b.missed.includes(w.id) || matched(w.id))
    .map((w) => ({ wordId: w.id, clean: !b.missed.includes(w.id) }));
  return { moves: b.moves, perWord };
}
