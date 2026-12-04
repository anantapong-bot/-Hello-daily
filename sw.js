// Hello Daily service worker (classic script, not a module).
// CACHE-BUST RULE: nothing to bump by hand. Any change to ASSETS or a cached file changes the hash below,
// and CACHE is 'hello-daily-' + the first 8 hex of that hash, so every new version installs into a NEW cache
// (a failed install never half-overwrites the live one) and activate deletes the old ones.
// After changing a cached file run `node tools/asset-hash.js --write`; tests/pwa.test.js enforces it.
// Changing these lines also changes sw.js bytes, so browsers install the new worker, which
// refetches every asset bypassing the HTTP cache.
// ASSETS-HASH: ef417a40416e641a35e4cfae668a4909075caa43eaac9f96cb6c86a4b222606a
const CACHE = 'hello-daily-ef417a40';
const FONT_CACHE = 'hello-daily-fonts-v1';
const ASSETS = [
  './',
  'content/dialogues-g1.json',
  'content/dialogues-g2.json',
  'content/dialogues-g3.json',
  'content/dialogues-g4.json',
  'content/g1.json',
  'content/g2.json',
  'content/g3.json',
  'content/g4.json',
  'content/grammar.json',
  'content/placement.json',
  'content/story-map.json',
  'content/vocab.json',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'index.html',
  'manifest.webmanifest',
  'src/app.js',
  'src/auth/session.js',
  'src/auth/setup.js',
  'src/auth/token.js',
  'src/audio/sfx.js',
  'src/audio/speech.js',
  'src/core/arcade.js',
  'src/core/dates.js',
  'src/core/dialogue-rules.js',
  'src/core/dialogue-view.js',
  'src/core/dialogue.js',
  'src/core/falling.js',
  'src/core/merge.js',
  'src/core/modes.js',
  'src/core/mounter.js',
  'src/core/onboarding.js',
  'src/core/pairs.js',
  'src/core/picker.js',
  'src/core/placement-flow.js',
  'src/core/placement.js',
  'src/core/play.js',
  'src/core/playerdata.js',
  'src/core/points.js',
  'src/core/random.js',
  'src/core/reconcile.js',
  'src/core/round.js',
  'src/core/srs.js',
  'src/core/story.js',
  'src/core/streak.js',
  'src/core/survival.js',
  'src/core/tier.js',
  'src/dev-seed.js',
  'src/storage/local.js',
  'src/storage/github-remote.js',
  'src/storage/sync.js',
  'src/sw-register.js',
  'src/ui/components.js',
  'src/ui/dialogue-chat.js',
  'src/ui/env.js',
  'src/ui/map-svg.js',
  'src/ui/play-shell.js',
  'src/ui/screens/arcade-result.js',
  'src/ui/screens/arcade.js',
  'src/ui/screens/dialogue-list.js',
  'src/ui/screens/dialogue-result.js',
  'src/ui/screens/dialogue.js',
  'src/ui/screens/falling.js',
  'src/ui/screens/grammar.js',
  'src/ui/screens/home.js',
  'src/ui/screens/line-complete.js',
  'src/ui/screens/login.js',
  'src/ui/screens/mission-result.js',
  'src/ui/screens/mission.js',
  'src/ui/screens/nickname.js',
  'src/ui/screens/pairs.js',
  'src/ui/screens/placement.js',
  'src/ui/screens/profile.js',
  'src/ui/screens/round.js',
  'src/ui/screens/settings.js',
  'src/ui/screens/story-complete.js',
  'src/ui/screens/story-map.js',
  'src/ui/screens/summary.js',
  'src/ui/screens/survival-over.js',
  'src/ui/screens/survival.js',
  'src/ui/screens/weekly.js',
  'src/ui/survival-view.js',
  'src/ui/sync-text.js',
  'src/ui/paste-setup.js',
  'src/core/doc-summary.js',
  'src/ui/styles.css',
];

// Never intercepted: the GitHub sync endpoint.
const PASS_THROUGH_HOSTS = ['api.github.com'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const KNOWN_CACHES = [CACHE, FONT_CACHE];

async function precache() {
  const cache = await caches.open(CACHE);
  await Promise.all(ASSETS.map(async (url) => {
    const res = await fetch(new Request(url, { cache: 'reload' }));
    if (!res.ok) throw new Error('precache failed: ' + url + ' ' + res.status);
    await cache.put(url, res);
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('hello-daily-') && !KNOWN_CACHES.includes(k))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (PASS_THROUGH_HOSTS.includes(url.hostname)) return;

  if (FONT_HOSTS.includes(url.hostname)) {
    // stale-while-revalidate into a separate cache (opaque responses are fine)
    event.respondWith(caches.open(FONT_CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      const net = fetch(req).then(async (res) => {
        if (res.ok || res.type === 'opaque') { try { await cache.put(req, res.clone()); } catch (e) { /* quota */ } }
        return res;
      }).catch(() => null);
      return hit || (await net) || Response.error();
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;

  const scope = new URL('./', self.location).href;
  let rel = url.href.slice(scope.length);
  if (url.href === scope || rel.startsWith('?') || rel.startsWith('#')) rel = './';
  const isAsset = ASSETS.includes(rel.split('?')[0].split('#')[0]);

  if (isAsset) {
    event.respondWith(
      caches.open(CACHE)
        .then((c) => c.match(req, { ignoreSearch: true }))
        .then((hit) => hit || fetch(req))
        .catch(() => Response.error())
    );
    return;
  }

  // other same-origin: network-first, cache fallback; navigations fall back to index.html
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && !(req.mode === 'navigate' && url.search)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(req, { ignoreSearch: true }))
          || (req.mode === 'navigate' ? await c.match('index.html') : null)
          || Response.error();
      })
  );
});
