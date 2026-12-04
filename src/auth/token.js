// The GitHub access token (fine-grained, one repo, Contents read/write). Device-local secret:
// stored ONLY under its own localStorage key; never inside PlayerData, never exported, synced, backed up,
// put in a link/URL, logged or shown again after it was pasted. Sign-out deletes it.
export const TOKEN_KEY = 'hello-daily:v1:gh-token';

const defaultStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

// Shape only (it says nothing about whether GitHub accepts it): github_pat_… or ghp_…, no whitespace, 20-255 chars.
export function isTokenShape(t) {
  return typeof t === 'string' && t.length >= 20 && t.length <= 255 && !/\s/.test(t) && (t.startsWith('github_pat_') || t.startsWith('ghp_'));
}

export function saveToken(token, storage = defaultStorage()) {
  if (!isTokenShape(token)) return false;
  try { if (!storage) return false; storage.setItem(TOKEN_KEY, token); return true; } catch { return false; }
}

export function loadToken(storage = defaultStorage()) {
  try {
    const t = storage?.getItem(TOKEN_KEY);
    return isTokenShape(t) ? t : null;
  } catch { return null; }
}

export function clearToken(storage = defaultStorage()) {
  try { storage?.removeItem(TOKEN_KEY); return true; } catch { return false; }
}

export const hasToken = (storage) => loadToken(storage) !== null;
