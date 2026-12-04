// Device-local flags for the optional GitHub sync. None of these is player data and none is ever synced.
// The signed-in flag holds ONLY the string '1' (never a token): it means "this device was signed in before".
export const SIGNED_IN_KEY = 'hello-daily:v1:signed-in';
export const SKIPPED_KEY = 'hello-daily:v1:login-skipped';
export const LAST_SYNC_KEY = 'hello-daily:v1:last-synced';

const defaultStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function flagOn(key, storage = defaultStorage()) {
  try { return storage?.getItem(key) === '1'; } catch { return false; }
}
function setFlag(key, on, storage = defaultStorage()) {
  try {
    if (!storage) return false;
    if (on) storage.setItem(key, '1'); else storage.removeItem(key);
    return true;
  } catch { return false; }
}

export const wasSignedIn = (s) => flagOn(SIGNED_IN_KEY, s);
export const setSignedIn = (on, s) => setFlag(SIGNED_IN_KEY, on, s);
export const loginSkipped = (s) => flagOn(SKIPPED_KEY, s);
export const setLoginSkipped = (on, s) => setFlag(SKIPPED_KEY, on, s);

// Epoch ms of the last successful sync on this device, or null.
export function getLastSynced(storage = defaultStorage()) {
  try {
    const n = Number(storage?.getItem(LAST_SYNC_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}
export function setLastSynced(ms, storage = defaultStorage()) {
  try { storage?.setItem(LAST_SYNC_KEY, String(Math.trunc(ms))); } catch { /* cosmetic */ }
}
