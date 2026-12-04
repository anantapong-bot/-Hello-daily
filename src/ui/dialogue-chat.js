import { startDialogue, current, apply } from '../core/dialogue.js';
import { GROUPS, enterAction } from '../core/dialogue-view.js';
import { playSfx, sfxEnabled } from '../audio/sfx.js';
import { cancelSpeech } from '../audio/speech.js';
import { esc, SPK_SVG } from './components.js';
import { pauseMenuHtml, watchFocus } from './play-shell.js';
import { mediaQuery, prefersReducedMotion } from './env.js';

const BEAT_MS = 900; // pause on an NPC line before the chat moves on by itself
const MODE_LABEL = { choose: 'เลือก 1 ใน 3', arrange: 'เรียงคำ' };

// The dialogue chat, shared by the practice screen and the story mission screen.
// Mounts into root and returns the cleanup function, or null when the dialogue cannot be played (bad data).
// opts = { mode: 'choose'|'arrange', onFinish(s), onQuit(s) }. The chat NEVER writes player data: the caller decides what to do.
//   onFinish(s) - once, when the last turn is done (s is the finished state).
//   onQuit(s)   - once, when the player leaves from the pause menu (s may be partial; s.results is empty when nothing was answered).
export function mountDialogue(root, ctx, dlg, opts) {
  const { mode, onFinish, onQuit } = opts;
  let s = startDialogue(dlg, mode, Math.random);
  if (!s) return null;

  const mm = mediaQuery();
  const reduced = prefersReducedMotion(mm);
  const sfxOn = () => sfxEnabled(ctx.data, mm);
  const gc = GROUPS[dlg.group] || GROUPS[1];
  const youCount = s.turns.filter((t) => t.who === 'you').length;
  const youIndex = (k) => s.turns.slice(0, k).filter((t) => t.who === 'you').length; // you turns before turn k

  let alive = true;
  let finished = false;
  let menuOpen = false;
  let beatId = null;
  let speakToken = 0;
  let voiceMissing = false;
  let placed = []; // arrange: indices into the current turn's chips
  let placedAt = -1;
  const thai = new Set(); // NPC turns whose Thai is showing

  function say(k) {
    const token = ++speakToken;
    Promise.resolve(ctx.speak(s.turns[k].en, ctx.data.settings.rate)).then((r) => {
      if (!alive || token !== speakToken || r !== 'no-voice' || voiceMissing) return;
      voiceMissing = true;
      draw();
    }, () => {});
  }

  function bubbleHtml(k) {
    const t = s.turns[k];
    if (t.who === 'npc') {
      const open = thai.has(k);
      return `<div class="who">คู่สนทนา</div><div class="brow"><button type="button" class="bub npc" data-thai="${k}" aria-expanded="${open}">
        <span class="en">${esc(t.en)}</span><small class="th${open ? '' : ' hid'}">${open ? esc(t.th) : 'แตะเพื่อดูคำแปล'}</small></button>
        <button type="button" class="sp" data-say="${k}" aria-label="ฟังประโยค"><span class="spc">${SPK_SVG}</span></button></div>`;
    }
    const ok = s.results[youIndex(k)];
    return ok
      ? `<div class="bub me"><span class="en">${esc(t.en)}</span><small>${esc(t.th)}</small></div>`
      : `<div class="bub fix" role="alert"><b>ประโยคที่ถูกคือ</b><span class="en">${esc(t.en)}</span><small>${esc(t.th)}</small></div>`;
  }

  function chatHtml() {
    let h = '';
    for (let k = 0; k <= s.i && k < s.turns.length; k++) {
      if (s.turns[k].who === 'you' && !(k < s.i || s.phase === 'feedback')) continue; // not answered yet
      h += bubbleHtml(k);
    }
    return h;
  }

  function stepsHtml() {
    let h = '<div class="dsteps" aria-hidden="true">';
    let y = 0;
    const cur = s.phase === 'done' ? -1 : youIndex(s.i);
    for (const t of s.turns) {
      if (t.who !== 'you') continue;
      const r = s.results[y];
      h += `<i class="${r === true ? 'on' : r === false ? 'bad' : y === cur ? 'now' : ''}"></i>`;
      y++;
    }
    return h + '</div>';
  }

  function panelHtml(c) {
    if (c.turn.who === 'npc') return '<div class="hd">กำลังคุยกันอยู่…</div>';
    if (c.phase === 'feedback') {
      const last = s.i >= s.turns.length - 1;
      return `<div class="hd">${c.correct ? 'ถูกต้อง' : 'ยังไม่ถูก ดูประโยคที่ถูกด้านบน'}</div>
        <button type="button" class="cta sign" data-next>${last ? 'ดูผล' : 'ต่อไป'}</button><div class="hd">กด Enter ได้</div>`;
    }
    if (s.mode === 'choose') {
      return `<div class="hd">เลือกประโยคที่คุณจะตอบ · กด 1–${c.options.length}</div>`
        + c.options.map((o, i) => `<button type="button" class="pk" data-choice="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join('');
    }
    const used = new Set(placed);
    const tray = placed.map((ci) => `<button type="button" class="key used" data-remove="${ci}">${esc(c.chips[ci])}</button>`).join('');
    const pool = c.chips.map((w, ci) => `<button type="button" class="key${used.has(ci) ? ' ghost' : ''}" data-add="${ci}" ${used.has(ci) ? 'disabled' : ''}>${esc(w)}</button>`).join('');
    return `<div class="hd">เรียงคำให้ตรงกับความหมาย · Enter ตรวจคำตอบ</div>
      <div class="th-prompt">${esc(c.turn.th)}</div>
      <div class="answer" aria-label="คำตอบของคุณ">${tray}</div><div class="pool">${pool}</div>
      <button type="button" class="cta" data-check ${placed.length ? '' : 'disabled'}>ตรวจคำตอบ</button>`;
  }

  function draw(focusSel) {
    if (!alive) return;
    const c = current(s);
    if (!c) return;
    if (placedAt !== s.i) { placed = []; placedAt = s.i; }
    const yNow = Math.min(youIndex(s.i) + (c.turn.who === 'you' ? 1 : 0), youCount);
    root.innerHTML = `<div class="dlg">
      <div class="tb3"><button type="button" class="exit" data-exit>พัก</button>
        <div><h3>${esc(dlg.title.th)}</h3><small>${esc(dlg.id)} · ${MODE_LABEL[s.mode]} · ประโยคของคุณ ${Math.max(1, yNow)} จาก ${youCount}</small></div>
        <span class="av" style="background:var(--green-soft)" aria-hidden="true">${gc.glyph}</span></div>
      ${stepsHtml()}
      ${voiceMissing ? `<div class="vnote" role="status">ไม่มีเสียงภาษาอังกฤษในเครื่องนี้ อ่านจากตัวหนังสือแทน</div>` : ''}
      <div class="dchat"><div class="chat" data-chat role="log" aria-live="polite">${chatHtml()}</div>
        <div class="picks">${panelHtml(c)}</div></div>
      ${menuOpen ? pauseMenuHtml('ไม่มีเวลาจำกัด พักได้เต็มที่') : ''}</div>`;
    const chat = root.querySelector('[data-chat]');
    chat.scrollTop = chat.scrollHeight;
    if (menuOpen) root.querySelector('[data-resume]').focus({ preventScroll: true });
    else if (focusSel) root.querySelector(focusSel)?.focus({ preventScroll: true });
    else if (c.phase === 'feedback') root.querySelector('[data-next]')?.focus({ preventScroll: true });
    if (!menuOpen && c.turn.who === 'npc' && beatId === null) {
      beatId = setTimeout(() => { beatId = null; advance(); }, reduced ? 250 : BEAT_MS);
    }
  }

  // Moves past an NPC line (or past the feedback of a you turn).
  function advance() {
    if (!alive || finished || menuOpen) return;
    const c = current(s);
    if (!c || (c.turn.who === 'you' && c.phase === 'ask')) return;
    clearTimeout(beatId);
    beatId = null;
    s = apply(s, { type: 'next' });
    if (s.phase === 'done') return finish();
    draw();
    const n = current(s);
    if (n && n.turn.who === 'npc') say(s.i);
    return undefined;
  }

  function answer(ev) {
    if (!alive || finished || menuOpen) return;
    const c = current(s);
    if (!c || c.turn.who !== 'you' || c.phase !== 'ask') return;
    const next = apply(s, ev);
    if (next === s) return;
    s = next;
    speakToken++;
    cancelSpeech();
    playSfx(s.picked ? 'ok' : 'bad', sfxOn()); // inside the gesture handler (iOS)
    draw();
  }

  function check() {
    const c = current(s);
    if (!c || !c.chips || !placed.length) return;
    answer({ type: 'arrange', words: placed.map((ci) => c.chips[ci]) });
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(beatId);
    onFinish(s);
  }

  function quit() {
    if (finished) return;
    finished = true;
    clearTimeout(beatId);
    cancelSpeech();
    onQuit(s);
  }

  function openMenu() {
    if (menuOpen || finished) return;
    menuOpen = true;
    clearTimeout(beatId);
    beatId = null;
    speakToken++;
    cancelSpeech();
    draw();
  }
  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    draw();
  }

  function onClick(e) {
    const t = e.target.closest('button');
    if (!t && e.target.closest('[data-chat]')) { // a tap on the empty chat moves an NPC line along
      const c = current(s);
      if (c && c.turn.who === 'npc') advance();
      return;
    }
    if (!t || t.disabled) return;
    const d = t.dataset;
    if ('choice' in d) answer({ type: 'choose', index: Number(d.choice) });
    else if ('add' in d) { placed.push(Number(d.add)); draw(`[data-remove="${d.add}"]`); }
    else if ('remove' in d) { placed = placed.filter((ci) => ci !== Number(d.remove)); draw(`[data-add="${d.remove}"]`); }
    else if ('check' in d) check();
    else if ('next' in d) advance();
    else if ('say' in d) say(Number(d.say));
    else if ('thai' in d) {
      const k = Number(d.thai);
      if (thai.has(k)) thai.delete(k); else { thai.add(k); if (k === s.i) s = apply(s, { type: 'reveal' }); }
      draw();
    } else if ('exit' in d) openMenu();
    else if ('resume' in d) closeMenu();
    else if ('quit' in d) quit();
  }
  root.addEventListener('click', onClick);

  function onKey(e) {
    if (!alive || finished || !root.isConnected) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); if (menuOpen) closeMenu(); else openMenu(); return; }
    if (menuOpen) return;
    const c = current(s);
    if (!c) return;
    if (e.key === 'Enter') {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      const d = btn ? btn.dataset : null;
      const control = !btn ? null : d && 'check' in d ? 'check' : d && 'next' in d ? 'next' : d && ('add' in d || 'remove' in d) ? 'chip' : 'other';
      const act = enterAction(control, c.turn.who, c.phase, s.mode);
      if (act === 'native' || act === 'none') return; // the browser activates a focused option/button itself
      e.preventDefault(); // our action; also stops Enter from clicking the focused button a second time
      if (e.repeat) return;
      if (act === 'advance') advance(); else check();
    } else if (c.turn.who === 'you' && c.phase === 'ask') {
      if (s.mode === 'choose' && e.key >= '1' && e.key <= '3') { e.preventDefault(); if (!e.repeat) answer({ type: 'choose', index: Number(e.key) - 1 }); }
      else if (s.mode === 'arrange' && e.key === 'Backspace' && placed.length) { e.preventDefault(); const ci = placed.pop(); draw(`[data-add="${ci}"]`); }
    }
  }
  document.addEventListener('keydown', onKey);
  const unwatch = watchFocus({ onHide: openMenu, onShow: () => {}, onBlur: () => { if (alive) openMenu(); } });

  draw();
  say(0);

  return () => {
    alive = false;
    clearTimeout(beatId);
    cancelSpeech();
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    unwatch();
  };
}
