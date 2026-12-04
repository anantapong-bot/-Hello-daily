// First-run order: login -> nickname -> placement -> home. Pure.
export function nextOnboardingScreen(data, signedIn) {
  if (data === null || data === undefined) return signedIn ? 'nickname' : 'login';
  if (data.nickname === '') return 'nickname';
  if (data.placement === null) return 'placement';
  return 'home';
}

// Where boot goes. `loaded` is what the store held (null = nothing stored). Login is optional: it is offered only on a
// first run, only when a setup link has been loaded on this device, and never again once skipped. Pure.
export function bootScreen({ loaded, hasSetup, skipped }) {
  if (loaded === null || loaded === undefined) return hasSetup && !skipped ? 'login' : 'nickname';
  return nextOnboardingScreen(loaded, true);
}

// Where to go after a settings import has been reloaded: `fresh` is what the store holds now (null if it
// cannot be read back). Same onboarding order as first run, so an import with no nickname asks for one. Pure.
export function routeAfterImport(fresh) {
  return fresh ? nextOnboardingScreen(fresh, true) : 'home';
}

// Nickname rules: trimmed, 1-20 characters (code points). Stored raw; renderers must esc().
export function validateNickname(input) {
  if (typeof input !== 'string') return { ok: false, reason: 'not text' };
  const value = input.trim();
  const n = [...value].length;
  if (n < 1) return { ok: false, reason: 'empty' };
  if (n > 20) return { ok: false, reason: 'too long' };
  return { ok: true, value };
}
