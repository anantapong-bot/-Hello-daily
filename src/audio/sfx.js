// Short WebAudio beeps for the arcade games. Separate from speech.js; never throws.

// Phones/tablets (coarse pointer) default to off, desktops to on.
export function sfxDefault(matchMedia) {
  try { return Boolean(matchMedia('(pointer: fine)').matches); } catch { return false; }
}

export function sfxEnabled(d, matchMedia) {
  const v = d && d.settings ? d.settings.sfx : null;
  return typeof v === 'boolean' ? v : sfxDefault(matchMedia);
}

const GAIN = 0.15; // <= 0.2
// [frequency Hz, start s, length s]; every note ends by 0.3 s.
const NOTES = {
  ok: [[880, 0, 0.12]],
  bad: [[180, 0, 0.2]],
  combo: [[660, 0, 0.1], [990, 0.1, 0.18]],
  end: [[520, 0, 0.1], [390, 0.1, 0.18]],
};

let shared = null;
function sharedCtx() {
  if (shared) return shared;
  const AC = typeof globalThis !== 'undefined' ? (globalThis.AudioContext || globalThis.webkitAudioContext) : null;
  if (!AC) return null;
  shared = new AC();
  return shared;
}

export function playSfx(name, enabled, ctx) {
  if (!enabled) return;
  try {
    const notes = NOTES[name];
    if (!notes) return;
    const c = ctx || sharedCtx();
    if (!c) return;
    if (c.state !== 'running' && typeof c.resume === 'function') { // suspended, or iOS 'interrupted'
      try { const p = c.resume(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* ignore */ }
    }
    const now = c.currentTime || 0;
    for (const [freq, at, len] of notes) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(GAIN, now + at);
      g.gain.exponentialRampToValueAtTime(0.001, now + at + len);
      o.connect(g);
      g.connect(c.destination);
      o.start(now + at);
      o.stop(now + at + len);
    }
  } catch { /* sound is never worth a crash */ }
}
