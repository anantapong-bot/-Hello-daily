// Which fun modes are open, and what they may draw from. Pure.
import { currentStation, storyRoute } from './story.js';
export const ARCADE_MIN_SEEN = 10;

// Items the player has met at least once (a graded card with seen > 0).
export function learnedItems(d, items) {
  const cards = (d && d.cards) || {};
  return (Array.isArray(items) ? items : []).filter((it) => {
    const c = cards[it.id];
    return Boolean(c) && c.seen > 0;
  });
}

export const PAIRS_MIN_WORDS = 6;

// Vocabulary words that count as met: any sentence of the word's day has been seen (cards[id].seen > 0).
export function availableWords(d, items, vocab) {
  const cards = (d && d.cards) || {};
  const days = new Set();
  for (const it of Array.isArray(items) ? items : []) {
    const c = cards[it.id];
    if (c && c.seen > 0) days.add(it.day);
  }
  return (Array.isArray(vocab) ? vocab : []).filter((w) => days.has(w.day));
}

export const STORY_DONE_LABEL = 'เดินทางครบทุกสายแล้ว';

// Story hub entry. Never locked by player data. Locked only when the content is unusable: dialogues failed or unknown,
// map missing, or a missing dialogue blocks the route (no current station and not finished). label = Thai label of the
// current station, or the completion label when all 20 are done; '' while locked.
function storyMode(d, dialogues, map) {
  const lines = map && Array.isArray(map.lines) ? map.lines : [];
  const ready = lines.length > 0 && Array.isArray(dialogues) && dialogues.length > 0;
  const base = { id: 'story', hidden: false };
  if (!ready) return { ...base, locked: true, label: '' };
  const cur = currentStation(d, map, dialogues);
  if (cur === null) {
    return storyRoute(d, map, dialogues) === 'story-complete' ? { ...base, locked: false, label: STORY_DONE_LABEL } : { ...base, locked: true, label: '' };
  }
  const st = lines.flatMap((l) => (Array.isArray(l.stations) ? l.stations : [])).find((x) => x.id === cur);
  return { ...base, locked: false, label: st ? st.label : '' };
}

// One source of truth for the hub and the side nav. isTouch hides the typing game.
// Survival opens with Arcade (same learned-sentence minimum). Dialogue is always open (see below). Story needs the loaded dialogues and story map (see storyMode).
export function availableModes(d, isTouch, items, vocab, dialogues, storyMap) {
  const arcadeOpen = learnedItems(d, items).length >= ARCADE_MIN_SEEN;
  const wordsOpen = availableWords(d, items, vocab).length >= PAIRS_MIN_WORDS;
  return [
    { id: 'arcade', locked: !arcadeOpen, hidden: false },
    { id: 'pairs', locked: !wordsOpen, hidden: false },
    { id: 'falling', locked: !wordsOpen, hidden: Boolean(isTouch) },
    { id: 'survival', locked: !arcadeOpen, hidden: false },
    // Dialogue never depends on progress. It is only locked when the dialogue list is KNOWN to be empty (load failed);
    // callers that pass nothing (undefined) get it open.
    { id: 'dialogue', locked: Array.isArray(dialogues) && dialogues.length === 0, hidden: false },
    storyMode(d, dialogues, storyMap),
  ];
}
