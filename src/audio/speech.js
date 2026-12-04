// Thin wrapper over the Web Speech API (speechSynthesis).

export const RATES = { slow: 0.7, normal: 1.0 };

const norm = (l) => (typeof l === 'string' ? l.toLowerCase().replace('_', '-') : '');

export function pickVoice(voices) {
  if (!Array.isArray(voices)) return null;
  return (
    voices.find((v) => norm(v && v.lang) === 'en-us') ||
    voices.find((v) => norm(v && v.lang).startsWith('en')) ||
    null
  );
}

const safeVoices = (synth) => { try { return synth.getVoices(); } catch { return []; } };
const hasVoices = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));

// Voice lists are often empty until the browser fires `voiceschanged` (Chrome, iOS). Wait up to ms for them.
// A voiceschanged event with the list still empty does not end the wait early.
function voicesWhenReady(synth, setT, clearT, ms) {
  const have = safeVoices(synth);
  if (hasVoices(have)) return Promise.resolve(have);
  return new Promise((resolve) => {
    let done = false;
    let timer = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearT(timer);
      try { if (typeof synth.removeEventListener === 'function') synth.removeEventListener('voiceschanged', onChange); } catch { /* ignore */ }
      resolve(safeVoices(synth));
    };
    const onChange = () => { if (hasVoices(safeVoices(synth))) finish(); };
    if (typeof synth.addEventListener === 'function') {
      try { synth.addEventListener('voiceschanged', onChange); } catch { /* the timer still ends the wait */ }
      timer = setT(finish, ms);
    } else {
      timer = setT(finish, 300); // no events: poll once
    }
  });
}

// Chrome can garbage-collect an utterance that nothing references, and then onend never fires.
let current = null;
export const currentUtterance = () => current;

// Bumped by cancelSpeech so a speak() still waiting for the voice list does not start on the next screen.
let generation = 0;

// Stops anything being spoken (leaving a screen). Never throws.
export function cancelSpeech(synth = globalThis.speechSynthesis) {
  generation++;
  try { if (synth && typeof synth.cancel === 'function') synth.cancel(); } catch { /* ignore */ }
}

export const rateMultiplier = (m) => (typeof m === 'number' && Number.isFinite(m) ? Math.min(2, Math.max(0.5, m)) : 1);

const safetyMs = (text) => Math.max(6000, 600 * text.trim().split(/\s+/).length);

/**
 * Speaks `text`. Resolves (never rejects) with one of:
 *  'spoken'      finished normally
 *  'no-voice'    definitely no English voice (after waiting up to 1 s for the voice list) or speech failed
 *  'blocked'     the browser refused (needs a tap)
 *  'interrupted' cut short by another speak()/cancel(); callers stay silent
 *  'timeout'     neither end nor error arrived in time; callers stay silent like 'interrupted'
 * opts: { setTimeoutFn, clearTimeoutFn, voiceWaitMs } are injectable for tests.
 * opts.multiplier (optional, finite number, clamped to 0.5..2) scales the rate: effective = RATES[rate] x multiplier.
 */
export function speak(
  text,
  rate,
  synth = globalThis.speechSynthesis,
  makeUtterance = (t) => new SpeechSynthesisUtterance(t),
  opts = {},
) {
  const setT = opts.setTimeoutFn ?? ((f, ms) => globalThis.setTimeout(f, ms));
  const clearT = opts.clearTimeoutFn ?? ((id) => globalThis.clearTimeout(id));
  const wait = opts.voiceWaitMs ?? 1000;
  const gen = generation;
  return new Promise((resolve) => {
    if (!synth || typeof text !== 'string' || text === '') return resolve('no-voice');
    voicesWhenReady(synth, setT, clearT, wait).then((voices) => {
      if (gen !== generation) return resolve('interrupted');
      let timer = null;
      let settled = false;
      const settle = (r) => { if (settled) return; settled = true; clearT(timer); if (current === u) current = null; resolve(r); };
      let u = null;
      try {
        const voice = pickVoice(voices);
        if (!voice) return settle('no-voice');
        u = makeUtterance(text);
        current = u;
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = (RATES[rate] ?? RATES.normal) * rateMultiplier(opts.multiplier);
        u.onend = () => settle('spoken');
        u.onerror = (e) => {
          const err = e && e.error;
          settle(err === 'not-allowed' ? 'blocked' : err === 'interrupted' || err === 'canceled' ? 'interrupted' : 'no-voice');
        };
        timer = setT(() => {
          if (settled) return;
          settle('timeout');
          try { synth.cancel(); } catch { /* ignore */ }
        }, safetyMs(text));
        synth.cancel();
        synth.speak(u);
      } catch {
        settle('blocked');
      }
    }, () => resolve('blocked'));
  });
}
