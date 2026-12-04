// Decides what to write when this tab saves: if another tab/device saved the same player since this tab
// last loaded/saved (stored.updatedAt !== baselineUpdatedAt), merge instead of overwriting. Pure.
import { mergePlayerData } from './merge.js';

export function reconcile(stored, next, baselineUpdatedAt) {
  if (!stored || stored.id !== next.id) return next;
  if (stored.updatedAt === baselineUpdatedAt) return next; // differs either way (clock moved back, future import): merge
  // This tab's own change is the most recent intent, so its scalars (settings, nickname) must win the merge
  // even if its updatedAt was never bumped; cards and rounds are unioned by merge.
  const mine = { ...next, updatedAt: Math.max(next.updatedAt, stored.updatedAt + 1) };
  return mergePlayerData(stored, mine);
}

// What ctx.update does: reconcile with what is stored, then save. Returns { data, replacedOther, saved }.
// If the stored doc belongs to ANOTHER player it is backed up first; if that backup fails nothing is written.
export function commitUpdate(store, next, baselineUpdatedAt) {
  const stored = store.load();
  const replacedOther = Boolean(stored && stored.id !== next.id);
  if (replacedOther && store.backupCurrent && !store.backupCurrent()) {
    return { data: next, replacedOther: false, saved: false }; // nothing written; lastError() holds the quota error
  }
  const data = reconcile(stored, next, baselineUpdatedAt);
  store.save(data);
  return { data, replacedOther, saved: !store.lastError() };
}

// What boot finds in storage: `data` is the valid doc or null; `unreadable` is true when null is because stored
// text could not be read (it is quarantined, and the screen asks before anything is overwritten). Empty = both falsy.
export function bootState(store) {
  const data = store.load();
  return { data, unreadable: data === null && store.unreadable() !== null };
}
