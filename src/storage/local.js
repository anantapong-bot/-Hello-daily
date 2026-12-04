import { validatePlayerData } from '../core/playerdata.js';
import { mergePlayerData } from '../core/merge.js';

export const PLAYER_KEY = 'hello-daily:v1:player';
export const RUN_KEY = 'hello-daily:v1:survival-run';
export const BACKUP_KEYS = ['hello-daily:v1:backup', 'hello-daily:v1:backup2', 'hello-daily:v1:backup3'];
export const QUARANTINE_KEYS = ['hello-daily:v1:unreadable', 'hello-daily:v1:unreadable2', 'hello-daily:v1:unreadable3'];

export const rawExportFileName = (today) => `hello-daily-raw-${today}.json`;

const describe = (e) => `${e && e.name ? e.name : 'Error'}: ${e && e.message ? e.message : String(e)}`;

/**
 * @typedef {Object} Store  (createLocalStore and createMemoryStore both implement this)
 * @property {() => object|null} load
 * @property {(d: object) => void} save
 * @property {() => string|null} lastError
 * @property {(cur?: object) => string|null} exportText
 * @property {(text: string) => {ok: boolean, reason?: string}} importText
 * @property {() => (string|null)} unreadable
 * @property {() => boolean|void} acknowledgeUnreadable
 * @property {() => void} discardUnreadable
 * @property {() => boolean} backupCurrent
 * @property {() => (string|null)} loadRun
 * @property {(text: string) => boolean} saveRun
 * @property {() => void} clearRun
 */
export function createLocalStore(storage) {
  let error = null;
  let ackRaw = null; // raw text of an unreadable blob the user agreed to overwrite

  const read = (k) => {
    try { const v = storage.getItem(k); return v === undefined ? null : v; } catch { return null; }
  };

  // 'empty' (nothing stored), 'ok' (valid) or 'bad' (text present but not parseable/valid).
  function inspect() {
    const raw = read(PLAYER_KEY);
    if (raw === null) return { state: 'empty', raw: null, data: null };
    try {
      const v = validatePlayerData(JSON.parse(raw));
      if (v.ok) return { state: 'ok', raw, data: v.data };
    } catch { /* fall through */ }
    return { state: 'bad', raw, data: null };
  }

  // Keep a copy of unreadable text, once. A different text goes to the next numbered slot (max 3).
  // Returns true only when a read-back proves a copy of `raw` is held; false when it could not be written.
  function quarantine(raw) {
    try {
      const held = QUARANTINE_KEYS.map(read);
      if (held.includes(raw)) return true;
      const free = held.indexOf(null);
      if (free >= 0) {
        storage.setItem(QUARANTINE_KEYS[free], raw);
      } else {
        storage.setItem(QUARANTINE_KEYS[2], held[1]); // all full: drop the oldest, keep the newest three
        storage.setItem(QUARANTINE_KEYS[1], held[0]);
        storage.setItem(QUARANTINE_KEYS[0], raw);
      }
    } catch { /* fall through to the read-back */ }
    return QUARANTINE_KEYS.map(read).includes(raw);
  }

  function load() {
    const i = inspect();
    if (i.state === 'bad') quarantine(i.raw);
    return i.data;
  }

  // Raw text of a stored blob that could not be read, else null.
  function unreadable() {
    const i = inspect();
    if (i.state !== 'bad') return null;
    quarantine(i.raw);
    return i.raw;
  }

  // The user chose to start over. Saving is unlocked only when a verified copy of the old text exists,
  // or when they confirm explicitly that they accept losing it ({ withoutCopy: true }). Returns whether unlocked.
  function acknowledgeUnreadable({ withoutCopy = false } = {}) {
    const i = inspect();
    if (i.state !== 'bad') return true;
    if (quarantine(i.raw) || withoutCopy) { ackRaw = i.raw; return true; }
    return false;
  }

  // Remove the unreadable blob from the live key (the quarantine copy stays).
  function discardUnreadable() {
    const i = inspect();
    if (i.state !== 'bad') return;
    if (!quarantine(i.raw)) return; // never remove the only copy
    try { storage.removeItem(PLAYER_KEY); } catch (e) { error = describe(e); }
  }

  function save(d) {
    const i = inspect();
    if (i.state === 'bad' && i.raw !== ackRaw) {
      quarantine(i.raw);
      error = 'unreadable-data';
      return;
    }
    try {
      storage.setItem(PLAYER_KEY, JSON.stringify(d));
      error = null;
    } catch (e) {
      error = describe(e);
    }
  }

  // Push the currently stored raw text into the backup slots (used before another player's data is replaced).
  function backupCurrent() {
    const raw = read(PLAYER_KEY);
    if (raw === null) return true;
    try {
      const olds = BACKUP_KEYS.map(read);
      const shifted = [raw, olds[0], olds[1]];
      for (let j = 2; j >= 0; j--) {
        if (shifted[j] === null) storage.removeItem(BACKUP_KEYS[j]);
        else storage.setItem(BACKUP_KEYS[j], shifted[j]);
      }
      return true;
    } catch (e) {
      error = describe(e);
      return false;
    }
  }

  // Pass the in-memory data to export what the player sees even when saving failed.
  // Without it: whatever is stored (null when nothing valid).
  function exportText(currentData) {
    if (currentData && typeof currentData === 'object') return JSON.stringify(currentData, null, 2);
    const d = load();
    return d === null ? null : JSON.stringify(d, null, 2);
  }

  function importText(text) {
    if (typeof text !== 'string' || text.trim() === '') return { ok: false, reason: 'empty input' };
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, reason: 'not valid JSON' };
    }
    const v = validatePlayerData(parsed);
    if (!v.ok) return { ok: false, reason: v.reason };
    try {
      const cur = inspect();
      // Same player on both sides: keep everybody's progress. Different player (or nothing valid): replace.
      const result = cur.state === 'ok' && cur.data.id === v.data.id ? mergePlayerData(cur.data, v.data) : v.data;
      if (cur.raw !== null) {
        if (cur.state === 'bad') quarantine(cur.raw);
        if (!backupCurrent()) return { ok: false, reason: error }; // newest first; the oldest of four falls off
      }
      storage.setItem(PLAYER_KEY, JSON.stringify(result));
      error = null;
      return { ok: true };
    } catch (e) {
      error = describe(e);
      return { ok: false, reason: error };
    }
  }

  // Saved Survival run (ids and answers only, no personal data; not synced). Never touches `error`, so a failed run
  // save cannot raise the player-data notice. Storage that throws behaves like an empty one.
  const loadRun = () => read(RUN_KEY);
  function saveRun(text) {
    if (typeof text !== 'string') return false;
    try { storage.setItem(RUN_KEY, text); return true; } catch { return false; }
  }
  function clearRun() {
    try { storage.removeItem(RUN_KEY); } catch { /* nothing to clear */ }
  }

  return { load, save, loadRun, saveRun, clearRun, exportText, importText, unreadable, backupCurrent, acknowledgeUnreadable, discardUnreadable, lastError: () => error };
}

// In-memory fallback with the same interface as createLocalStore (used when localStorage is unavailable).
export function createMemoryStore() {
  let text = null;
  let run = null;
  const read = () => {
    try { const v = validatePlayerData(JSON.parse(text)); return v.ok ? v.data : null; } catch { return null; }
  };
  return {
    load: () => (text ? read() : null),
    save: (d) => { text = JSON.stringify(d); },
    exportText: (cur) => {
      const d = cur && typeof cur === 'object' ? cur : (text ? read() : null);
      return d === null ? null : JSON.stringify(d, null, 2);
    },
    importText: (t) => {
      let parsed;
      try { parsed = JSON.parse(t); } catch { return { ok: false, reason: 'not valid JSON' }; }
      const v = validatePlayerData(parsed);
      if (!v.ok) return { ok: false, reason: v.reason };
      const cur = text ? read() : null;
      text = JSON.stringify(cur && cur.id === v.data.id ? mergePlayerData(cur, v.data) : v.data);
      return { ok: true };
    },
    unreadable: () => null,
    acknowledgeUnreadable: () => {},
    discardUnreadable: () => {},
    backupCurrent: () => true,
    lastError: () => null,
    // Saved Survival run: kept in memory only.
    loadRun: () => run,
    saveRun: (t) => { if (typeof t !== 'string') return false; run = t; return true; },
    clearRun: () => { run = null; },
  };
}
