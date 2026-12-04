// Setup link: which private GitHub repo holds the progress file. Only non-secret names travel in
// `https://<pages-origin>/#setup=<base64url(JSON)>`: {owner, repo, path?}. The access token is NEVER part of the link
// (see token.js); the config is never part of PlayerData and never synced.
export const SETUP_KEY = 'hello-daily:v1:setup';
export const DEFAULT_PATH = 'progress.json';

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,37}[A-Za-z0-9])?$/; // GitHub logins incl. Enterprise Managed Users (name_shortcode); 1-39 chars
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const PATH_RE = /^[A-Za-z0-9._/-]{1,100}$/;

// A token typed at the wrong prompt must never travel in a link or a request URL.
const looksLikeToken = (v) => typeof v === 'string' && /(^|\/)(ghp_|gho_|ghu_|ghs_|ghr_|github_pat_)/i.test(v);

function validPath(p) {
  return typeof p === 'string' && PATH_RE.test(p) && !p.includes('..') && !p.startsWith('/') && !p.endsWith('/') && !p.includes('//');
}

// Returns a clean {owner, repo, path} (path defaulted) or null. Extra fields (e.g. a token) are dropped.
function clean(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  if ([c.owner, c.repo, c.path].some(looksLikeToken)) return null;
  if (typeof c.owner !== 'string' || !OWNER_RE.test(c.owner)) return null;
  if (typeof c.repo !== 'string' || !REPO_RE.test(c.repo) || c.repo === '.' || c.repo === '..') return null;
  const path = c.path === undefined || c.path === null || c.path === '' ? DEFAULT_PATH : c.path;
  if (!validPath(path)) return null;
  return { owner: c.owner, repo: c.repo, path };
}

function toB64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(s) {
  const std = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(std + '='.repeat((4 - (std.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function encodeSetup(cfg) {
  const c = clean(cfg);
  if (!c) throw new Error('invalid setup config');
  return toB64Url(JSON.stringify(c));
}

// Accepts '#setup=<b64>', 'setup=<b64>' or '<b64>'. Never throws.
export function decodeSetup(fragment) {
  try {
    if (typeof fragment !== 'string') return null;
    const b64 = fragment.replace(/^#/, '').replace(/^setup=/, '');
    if (!/^[A-Za-z0-9_-]+$/.test(b64)) return null;
    return clean(JSON.parse(fromB64Url(b64)));
  } catch { return null; }
}

export function saveSetup(storage, cfg) {
  const c = clean(cfg);
  if (!c) return false;
  try { storage.setItem(SETUP_KEY, JSON.stringify(c)); return true; } catch { return false; }
}

export function loadSetup(storage) {
  try {
    const raw = storage.getItem(SETUP_KEY);
    return raw ? clean(JSON.parse(raw)) : null;
  } catch { return null; }
}

// Boot helper: if the URL carries '#setup=', store a valid config and strip the fragment from the address bar
// (also when it was garbage, so a bad link does not linger). Returns true when a config was saved. Never throws.
export function takeSetupFromLocation(loc, hist, storage) {
  try {
    if (!loc || typeof loc.hash !== 'string' || !loc.hash.startsWith('#setup=')) return false;
    const cfg = decodeSetup(loc.hash);
    const saved = cfg ? saveSetup(storage, cfg) : false;
    try { hist.replaceState(null, '', (loc.pathname || '/') + (loc.search || '')); } catch { /* cosmetic */ }
    return saved;
  } catch { return false; }
}

// Pasted by the player (the installed iPhone app has no address bar): the full link or just the base64 part.
// Returns a clean {owner, repo, path} or null. Never throws; the pasted text is never logged or returned.
export function parseSetupInput(text) {
  try {
    if (typeof text !== 'string') return null;
    const t = text.trim();
    const i = t.indexOf('#setup=');
    return decodeSetup(i >= 0 ? t.slice(i) : t.replace(/\s+/g, ''));
  } catch { return null; }
}

// Paste flow: parse, then store. Returns {ok:true, cfg} or {ok:false, reason:'invalid'|'save-failed'}. Never throws.
export function applySetupText(storage, text) {
  const cfg = parseSetupInput(text);
  if (!cfg) return { ok: false, reason: 'invalid' };
  return saveSetup(storage, cfg) ? { ok: true, cfg } : { ok: false, reason: 'save-failed' };
}

// True when the address carries a '#setup=' fragment (so a failed take can be told to the player). Never throws.
export const hasSetupFragment = (loc) => Boolean(loc) && typeof loc.hash === 'string' && loc.hash.startsWith('#setup=');
