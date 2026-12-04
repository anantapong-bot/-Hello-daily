// Keeps the cleanup of the screen on display. mount(fn) runs the previous cleanup, then fn (which renders and may return
// a cleanup). If fn itself triggered another mount (a navigate inside render), the inner screen is the one on display:
// its cleanup is kept and the outer, dead screen's cleanup runs at once.
export function createMounter() {
  let seq = 0;
  let cleanup = null;
  return {
    mount(fn) {
      if (cleanup) { const c = cleanup; cleanup = null; c(); }
      const mine = ++seq;
      const out = fn();
      if (mine === seq) cleanup = typeof out === 'function' ? out : null;
      else if (typeof out === 'function') out();
    },
  };
}
