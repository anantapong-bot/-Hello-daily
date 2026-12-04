// Remote store: one JSON file in a private GitHub repo, through the Contents API (browser CORS is supported).
// The token travels only in the Authorization header: never in the URL, the body or an error message.
// Never retries by itself; the sync engine decides what to do with a RemoteError.
export class RemoteError extends Error {
  constructor(reason) {
    super(`remote: ${reason}`);
    this.name = 'RemoteError';
    this.reason = reason;
  }
}

export const REMOTE_TIMEOUT_MS = 20_000;
export const MAX_DOC_BYTES = 900_000; // the Contents API returns an empty body above 1 MB; stay well below
const API = 'https://api.github.com';
const VERSION = '2022-11-28';

export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToUtf8(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

export function createGithubStore(cfg, fetchFn = (...a) => fetch(...a), timeoutMs = REMOTE_TIMEOUT_MS) {
  const path = cfg.path || 'progress.json';
  const repoUrl = `${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
  const fileUrl = `${repoUrl}/contents/${encPath(path)}`;
  let sha = null; // blob sha of the file as last seen/written by this instance

  // One request with a hard timeout. Resolves {res, text}; throws RemoteError('network'|'timeout'). The token is only in headers.
  async function call(token, method, url, accept, body) {
    let timer;
    const ac = typeof AbortController === 'undefined' ? null : new AbortController();
    try {
      const timedOut = new Promise((_, reject) => { timer = setTimeout(() => { try { ac?.abort(); } catch { /* nothing */ } reject(new RemoteError('timeout')); }, timeoutMs); });
      return await Promise.race([
        (async () => {
          const headers = { Authorization: `Bearer ${token}`, Accept: accept, 'X-GitHub-Api-Version': VERSION };
          if (body !== undefined) headers['Content-Type'] = 'application/json';
          // cache: 'no-store' because GitHub sends max-age=60: the HTTP cache must never answer a read
          const res = await fetchFn(url, { method, headers, cache: 'no-store', ...(body !== undefined ? { body } : {}), ...(ac ? { signal: ac.signal } : {}) });
          return { res, text: await res.text() };
        })(),
        timedOut,
      ]);
    } catch (e) {
      throw e instanceof RemoteError ? e : new RemoteError('network');
    } finally {
      clearTimeout(timer);
    }
  }

  const parse = (text) => { try { return JSON.parse(text); } catch { throw new RemoteError('bad response'); } };
  // 409 is always a stale write. 422 is one only when GitHub's message talks about the sha; any other 422 is 'rejected'.
  function failFor(status, text = '') {
    if (status === 401) return new RemoteError('bad token');
    if (status === 403 || status === 429) return new RemoteError('forbidden');
    if (status === 404) return new RemoteError('not found');
    if (status === 409) return new RemoteError('conflict');
    if (status === 422) {
      let m = '';
      try { const j = JSON.parse(text); m = typeof j?.message === 'string' ? j.message : ''; } catch { /* no message */ }
      return new RemoteError(/sha|does not match|is at/i.test(m) ? 'conflict' : 'rejected');
    }
    return new RemoteError('bad response');
  }

  return {
    async get(token) {
      const JSON_ACCEPT = 'application/vnd.github+json';
      const { res, text } = await call(token, 'GET', fileUrl, JSON_ACCEPT);
      if (res.status === 404) {
        // the file is missing, or the repo itself is unreachable (wrong name / token without access): tell them apart
        const r2 = await call(token, 'GET', repoUrl, JSON_ACCEPT);
        if (r2.res.status === 200) { sha = null; return null; }
        throw failFor(r2.res.status);
      }
      if (!res.ok) throw failFor(res.status);
      const meta = parse(text);
      if (!meta || typeof meta !== 'object' || Array.isArray(meta) || typeof meta.sha !== 'string') throw new RemoteError('bad response');
      let body;
      if (typeof meta.content === 'string' && meta.content !== '') {
        try { body = base64ToUtf8(meta.content); } catch { throw new RemoteError('bad response'); }
      } else if (meta.size > 0) {
        const raw = await call(token, 'GET', fileUrl, 'application/vnd.github.raw+json'); // large file: content comes back empty
        if (!raw.res.ok) throw failFor(raw.res.status);
        body = raw.text;
      } else {
        sha = meta.sha; // an empty file counts as no data yet
        return null;
      }
      const doc = parse(body);
      sha = meta.sha;
      return doc;
    },
    async put(token, doc) {
      const json = JSON.stringify(doc);
      if (new TextEncoder().encode(json).length > MAX_DOC_BYTES) throw new RemoteError('too large');
      const payload = { message: 'sync', content: utf8ToBase64(json) };
      if (sha) payload.sha = sha;
      const { res, text } = await call(token, 'PUT', fileUrl, 'application/vnd.github+json', JSON.stringify(payload));
      if (!res.ok) throw failFor(res.status, text);
      const j = parse(text);
      if (!j || typeof j !== 'object' || !j.content || typeof j.content.sha !== 'string') throw new RemoteError('bad response');
      sha = j.content.sha;
    },
  };
}
