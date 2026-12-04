// Browser-environment helpers shared by the screens. Nothing runs at import time, so Node can import this file.
export const MIN_WIDTH = 720;

// matchMedia bound to globalThis, or undefined where there is none (tests, old browsers).
export function mediaQuery() {
  return typeof matchMedia === 'function' ? matchMedia.bind(globalThis) : undefined;
}

export function prefersReducedMotion(mm = mediaQuery()) {
  try { return Boolean(mm && mm('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

// Desktop = a fine pointer and a window at least MIN_WIDTH px wide.
export function isDesktop(mm = mediaQuery(), width = typeof innerWidth === 'number' ? innerWidth : 0) {
  let coarse = false;
  try { coarse = Boolean(mm && mm('(pointer: coarse)').matches); } catch { coarse = false; }
  return !coarse && width >= MIN_WIDTH;
}

// Saves text as a file through a temporary link; the object URL is released after 1 s.
export function downloadText(fileName, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Screen-reader announcement through the persistent #live region in index.html (it is never redrawn, so
// text set here is always read). The text is cleared first and set on the next frame so a repeat is read again.
export function announce(text, doc = typeof document === 'undefined' ? null : document, raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 16)) {
  const el = doc && typeof doc.getElementById === 'function' ? doc.getElementById('live') : null;
  if (!el) return;
  el.textContent = '';
  raf(() => { el.textContent = text; });
}
