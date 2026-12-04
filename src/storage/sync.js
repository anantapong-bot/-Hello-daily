// Sync engine: merges this device's player data with the copy in the cloud (a private GitHub repo) and writes the result to both.
// The local store stays the source of truth for the screens; this module only touches PLAYER_KEY, through the same
// commitUpdate/reconcile path as ctx.update (so the A1 backup rule holds). Survival run, backup and quarantine slots are never read.
import { mergePlayerData } from '../core/merge.js';
import { validatePlayerData } from '../core/playerdata.js';
import { commitUpdate } from '../core/reconcile.js';
import { summarizeDoc } from '../core/doc-summary.js';

export const SUPPORTED_SCHEMA = 3;
const AUTH_REASONS = new Set(['bad token']);
export const SYNC_TIMEOUT_MS = 30_000;

const str = (x) => JSON.stringify(x);
const done = (status, extra = {}) => ({ status, ...extra });

// A failed remote call: network -> offline; token problems -> needs-signin; anything else -> error.
function fromRemoteError(e, data) {
  const reason = e && typeof e.reason === 'string' ? e.reason : 'unexpected';
  if (reason === 'not found') return done('error', { reason: 'not-found' }); // repo name wrong or the token cannot see it
  if (reason === 'rejected') return done('error', { reason: 'rejected' });
  if (reason === 'forbidden') return done('error', { reason: 'forbidden' }); // no permission, or GitHub's rate limit
  if (reason === 'too large') return done('error', { reason: 'too-large' });
  if (reason === 'network' || reason === 'timeout') return done('offline', data ? { data } : {});
  if (AUTH_REASONS.has(reason)) return done('needs-signin', { reason });
  return done('error', { reason });
}

// True when the in-memory state may follow the store after this result: only a clean 'synced' and a store without a save error.
export const shouldAdopt = (result, storeError) => Boolean(result) && result.status === 'synced' && !storeError;

// ctl.dead is set by the watchdog or by cancelSync: a dead run never writes (locally or to the cloud).
async function fetchServer({ remote, getToken }, ctl) {
  let token = null;
  try { token = await getToken(); } catch { token = null; }
  if (ctl.dead) return { out: done('needs-signin', { reason: 'cancelled' }) };
  if (typeof token !== 'string' || token === '') return { out: done('needs-signin') };
  let serverRaw;
  try { serverRaw = await remote.get(token); } catch (e) { return { out: fromRemoteError(e) }; }
  if (ctl.dead) return { out: done('offline') };
  let server = null;
  if (serverRaw !== null && serverRaw !== undefined) {
    if (serverRaw && typeof serverRaw === 'object' && Number.isFinite(serverRaw.schema) && serverRaw.schema > SUPPORTED_SCHEMA) {
      return { out: done('error', { reason: 'newer-schema' }) }; // an older build must not touch (or overwrite) newer data
    }
    const v = validatePlayerData(serverRaw);
    if (!v.ok) return { out: done('error', { reason: 'bad-server-data' }) };
    server = v.data;
  }
  return { token, server };
}

// attempt 0 is the normal run; attempt 1 is the single bounded re-run after a 'conflict' (stale or missing sha on put).
async function run(deps, ctl, attempt = 0) {
  const { local, remote } = deps;
  if (typeof local?.unreadable === 'function' && local.unreadable() !== null) return done('error', { reason: 'local-unreadable' });
  const f = await fetchServer(deps, ctl);
  if (f.out) return f.out;
  const { token, server } = f;

  // Read local AFTER the network wait: a round saved while get() was in flight is part of what we merge.
  const mine = local.load();
  let result; // the doc that is now stored locally
  if (mine === null) {
    if (server === null) return done('synced', {}); // nothing on either side yet
    const c = commitUpdate(local, server, 0);
    if (!c.saved) return done('error', { reason: 'save-failed' });
    result = c.data;
  } else if (server === null) {
    result = mine;
  } else {
    if (mine.id !== server.id) return done('error', { reason: 'different-player', local: summarizeDoc(mine), cloud: summarizeDoc(server) });
    const merged = mergePlayerData(mine, server);
    if (str(merged) === str(mine)) result = mine;
    else {
      const c = commitUpdate(local, merged, mine.updatedAt);
      if (!c.saved) return done('error', { reason: 'save-failed' });
      result = c.data;
    }
  }

  if (server !== null && str(result) === str(server)) return done('synced', { data: result }); // cloud already equal
  if (ctl.dead) return done('offline', { data: result });
  try { await remote.put(token, result); } catch (e) {
    if (e && e.reason === 'conflict') return attempt === 0 ? run(deps, ctl, 1) : done('error', { reason: 'conflict' }); // re-get -> merge -> save -> put, once
    return fromRemoteError(e, result);
  }
  return done('synced', { data: result });
}

// The user chose "use the cloud copy" on a different-player conflict: replace this device's doc with the cloud doc.
// commitUpdate backs the local doc up first (A1); if that fails nothing is written.
async function adopt(deps, ctl) {
  const { local } = deps;
  if (typeof local?.unreadable === 'function' && local.unreadable() !== null) return done('error', { reason: 'local-unreadable' });
  const f = await fetchServer(deps, ctl);
  if (f.out) return f.out;
  if (f.server === null) return done('error', { reason: 'no-cloud-data' });
  if (ctl.dead) return done('offline');
  const c = commitUpdate(local, f.server, 0);
  if (!c.saved) return done('error', { reason: local.load() ? 'backup-failed' : 'save-failed' });
  return done('synced', { data: c.data });
}

const running = new WeakMap(); // local store -> { p, ctl, rerun }

function guarded(deps, work, timeoutMs, canRerun, onRerun) {
  const key = deps && deps.local;
  const cur = key && running.get(key);
  if (cur) { if (canRerun) cur.rerun = true; return cur.p; } // two calls never overlap; a call made meanwhile re-runs once after
  const ctl = { dead: false };
  const entry = { ctl, rerun: false, p: null };
  const timer = { id: null };
  const watchdog = new Promise((resolve) => { timer.id = setTimeout(() => { ctl.dead = true; resolve(done('offline', { reason: 'timeout' })); }, timeoutMs); });
  const job = (async () => { try { return await work(deps, ctl); } catch { return done('error', { reason: 'unexpected' }); } })();
  entry.p = Promise.race([job, watchdog]).then((r) => { clearTimeout(timer.id); return r; });
  if (key) {
    running.set(key, entry);
    entry.p.then(() => {
      if (running.get(key) === entry) running.delete(key);
      if (entry.rerun && !entry.ctl.cancelled) guarded(deps, work, timeoutMs, false).then((r) => { if (onRerun) onRerun(r); }).catch(() => {});
    });
  }
  return entry.p;
}

/**
 * @param {{local: object, remote: {get: Function, put: Function}, getToken: () => Promise<string|null>}} deps
 * @param {{timeoutMs?: number}} [opts] overall watchdog: a stalled run settles as 'offline' and frees the guard
 * @returns {Promise<{status: 'synced'|'offline'|'needs-signin'|'error', data?: object, reason?: string}>} never rejects
 */
export function syncNow(deps, opts = {}) {
  return guarded(deps, run, opts.timeoutMs ?? SYNC_TIMEOUT_MS, true, opts.onRerun); // onRerun gets the result of the follow-up run
}

export function useCloudCopy(deps, opts = {}) {
  return guarded(deps, adopt, opts.timeoutMs ?? SYNC_TIMEOUT_MS, false);
}

// Sign-out: the run in flight (if any) writes nothing more, and no re-run follows.
export function cancelSync(local) {
  const cur = local && running.get(local);
  if (cur) { cur.ctl.dead = true; cur.ctl.cancelled = true; cur.rerun = false; }
}
