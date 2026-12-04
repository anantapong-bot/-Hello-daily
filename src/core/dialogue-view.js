// Pure helpers for the dialogue list and result screens (no DOM). Browser-safe.
import { UNLOCK_AT, ARRANGE_AT } from './dialogue.js';

export const LOCK_REASON = 'เล่นบทก่อนหน้าให้ได้อย่างน้อย 50% ก่อน';
export const LOAD_FAILED_TEXT = 'โหลดบทสนทนาไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง';

// Scenario groups (Thai name, accent colour, avatar glyph) keyed by Dialogue.group.
export const GROUPS = {
  1: { name: 'ทักทายและคุยเล็กน้อย', color: 'var(--green)', glyph: '👋' },
  2: { name: 'ร้านอาหารและช้อปปิ้ง', color: 'var(--blue)', glyph: '☕' },
  3: { name: 'เดินทางและโรงแรม', color: 'var(--amber)', glyph: '✈' },
  4: { name: 'สุขภาพและเพื่อนร่วมงาน', color: 'var(--violet)', glyph: '🗓' },
};

const own = (o, k) => o !== null && typeof o === 'object' && Object.hasOwn(o, k);
export const entryOf = (data, id) => (data && own(data.dialogues, id) ? data.dialogues[id] : null);

// Best score as a whole percent, or null when the dialogue was never finished.
export function bestPercent(entry) {
  return entry && Number.isFinite(entry.best) && entry.plays > 0 ? Math.round(entry.best * 100) : null;
}

// 'hi' (>= 80%), 'mid' (>= 50%), 'lo' (below), 'no' (never played).
export function scoreTone(entry) {
  const p = bestPercent(entry);
  if (p === null) return 'no';
  return p >= ARRANGE_AT * 100 ? 'hi' : p >= UNLOCK_AT * 100 ? 'mid' : 'lo';
}

// Groups in ascending group number; inside a group the file order is kept. n = position inside the group (1-based).
export function groupDialogues(all) {
  const by = new Map();
  for (const dl of Array.isArray(all) ? all : []) {
    if (!by.has(dl.group)) by.set(dl.group, []);
    by.get(dl.group).push(dl);
  }
  return [...by.keys()].sort((a, b) => a - b).map((g) => ({ group: g, items: by.get(g).map((dl, i) => ({ dlg: dl, n: i + 1 })) }));
}

// { played, total, avg } where avg = mean best percent over played dialogues (null when none).
export function listSummary(data, all) {
  const list = Array.isArray(all) ? all : [];
  const pcts = list.map((dl) => bestPercent(entryOf(data, dl.id))).filter((p) => p !== null);
  return { played: pcts.length, total: list.length, avg: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null };
}

export const playedCount = (data, items) => items.filter((it) => bestPercent(entryOf(data, it.dlg.id)) !== null).length;

// What Enter does in the chat. control = the focused control: null (page/body), 'check', 'next', 'chip' (tray/pool chip)
// or 'other' (an option, the pause/exit buttons, speaker, Thai bubble). 'native' = do nothing and let the browser
// activate the focused button; 'advance' / 'check' = our action (caller prevents default); 'none' = ignore.
export function enterAction(control, who, phase, mode) {
  if (control === 'other' || control === 'chip') return 'native'; // a chip is placed by the browser's own click
  if (control === 'next') return 'advance';
  if (control === 'check') return 'check';
  if (who === 'npc' || phase === 'feedback') return 'advance';
  if (mode === 'arrange') return 'check';
  return 'none';
}
