import { todayLocal } from '../../core/dates.js';
import { createFalling, tick, type, resume, isOver, result, LIVES, MIN_WORDS } from '../../core/falling.js';
import { finishFalling } from '../../core/play.js';
import { availableWords, PAIRS_MIN_WORDS } from '../../core/modes.js';
import { playSfx, sfxEnabled } from '../../audio/sfx.js';
import { esc } from '../components.js';
import { msg, pauseMenuHtml, guardedCommit, resultFooterHtml, watchFocus, WORDS_LOCKED_TEXT, VOCAB_FAILED_TEXT } from '../play-shell.js';
import { isDesktop, announce, mediaQuery } from '../env.js';

export const DESKTOP_ONLY_TEXT = 'เกมนี้เล่นบนคอมพิวเตอร์ (ต้องใช้คีย์บอร์ด)';
const POOL_SIZE = 20;
const FLASH_MS = 700;

// The lowest-box available words (never-played = -1), ties at random.
export function pickPool(data, available, rng) {
  const box = (w) => (data.cards[w.id] ? data.cards[w.id].box : -1);
  const keyed = available.map((w) => ({ w, r: rng() }));
  keyed.sort((a, b) => box(a.w) - box(b.w) || a.r - b.r);
  return keyed.slice(0, POOL_SIZE).map((k) => k.w);
}

export function render(root, ctx) {
  if (!isDesktop()) return msg(root, ctx, DESKTOP_ONLY_TEXT);
  if (ctx.vocabFailed) return msg(root, ctx, VOCAB_FAILED_TEXT);
  if (availableWords(ctx.data, ctx.items, ctx.vocab).length < PAIRS_MIN_WORDS) return msg(root, ctx, WORDS_LOCKED_TEXT);

  const today = todayLocal(); // fixed at start, like the daily round
  const mm = mediaQuery();
  const sfxOn = () => sfxEnabled(ctx.data, mm);
  const startId = ctx.data.id; // another player loaded mid-game must not receive this result
  const now = () => performance.now(); // one time base for tick / pause / resume

  let alive = true;
  let s = null;
  let pool = [];
  let finished = false;
  let menuOpen = false;
  let paused = false;
  let rafId = 0;
  let flashId = null;
  let els = new Map(); // en -> element
  let input = null;
  let fall = null;

  function start() {
    clearTimeout(flashId);
    cancelAnimationFrame(rafId);
    finished = false;
    menuOpen = false;
    paused = false;
    pool = pickPool(ctx.data, availableWords(ctx.data, ctx.items, ctx.vocab), Math.random);
    s = createFalling(pool, Math.random, now());
    if (pool.length < MIN_WORDS) { msg(root, ctx, WORDS_LOCKED_TEXT); return; }
    drawPlay();
    rafId = requestAnimationFrame(frame);
  }

  const heartsHtml = () => Array.from({ length: LIVES }, (_, i) => `<span class="${i < s.lives ? '' : 'lost'}">♥</span>`).join('');

  const menuHtml = () => pauseMenuHtml('คำหยุดร่วงแล้ว');

  function drawPlay() {
    els = new Map();
    root.innerHTML = `<div class="stage fal">
      <div class="stagebar"><button type="button" class="exit" data-exit>ออก</button>
        <div class="lives" data-lives role="img" aria-label="ชีวิตเหลือ 3"></div>
        <div class="fal-sc"><span class="l">ระดับ</span> <b data-level></b> <span class="l">จับได้</span> <b data-caught></b></div></div>
      <div class="fall" data-fall></div>
      <div class="tbox"><input type="text" data-input autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" lang="en" inputmode="text" aria-label="พิมพ์คำอังกฤษของคำที่ร่วง" placeholder="พิมพ์คำอังกฤษที่นี่"><span class="plus" data-plus aria-hidden="true"></span></div>
      <div class="hint" data-note>พิมพ์คำอังกฤษของคำที่ร่วง ระบบจับให้ทันทีที่พิมพ์ครบ กด Enter เพื่อล้างช่อง</div>
      ${menuOpen ? menuHtml() : ''}</div>`;
    input = root.querySelector('[data-input]');
    fall = root.querySelector('[data-fall]');
    input.addEventListener('input', onInput);
    input.addEventListener('keydown', onInputKey);
    updateHud();
    if (menuOpen) root.querySelector('[data-resume]').focus({ preventScroll: true });
    else input.focus({ preventScroll: true });
  }

  function updateHud() {
    const q = (sel) => root.querySelector(sel);
    q('[data-lives]').innerHTML = heartsHtml();
    q('[data-lives]').setAttribute('aria-label', `ชีวิตเหลือ ${s.lives}`);
    q('[data-level]').textContent = String(s.level);
    q('[data-caught]').textContent = String(s.caught);
  }

  function updateWords() {
    const live = new Set(s.words.map((w) => w.en));
    for (const [en, el] of els) if (!live.has(en)) { el.remove(); els.delete(en); }
    for (const w of s.words) {
      let el = els.get(w.en);
      if (!el) {
        el = document.createElement('div');
        el.className = 'fw';
        el.innerHTML = `<span aria-hidden="true">${esc(w.emoji)}</span>${esc(w.th)}`;
        el.style.left = `${w.x}%`;
        fall.appendChild(el);
        els.set(w.en, el);
      }
      el.style.top = `${w.y}%`;
    }
  }

  function frame() {
    if (!alive || finished) return;
    if (!paused) {
      const before = s.lives;
      s = tick(s, now());
      if (s.lives !== before) { playSfx('bad', sfxOn()); updateHud(); }
      updateWords();
      if (isOver(s)) return finish();
    }
    rafId = requestAnimationFrame(frame);
  }

  function flashPlus() {
    const p = root.querySelector('[data-plus]');
    if (!p) return;
    p.textContent = '+5';
    p.classList.add('on');
    announce(`จับได้แล้ว ${s.caught} คำ`);
    clearTimeout(flashId);
    flashId = setTimeout(() => { flashId = null; p.classList.remove('on'); }, FLASH_MS);
  }

  function onInput() {
    if (!alive || finished || paused) return;
    const note = root.querySelector('[data-note]');
    const v = input.value;
    const thai = /[^\x20-\x7e]/.test(v);
    note.classList.toggle('warn', thai);
    if (thai) note.textContent = 'ตอนนี้พิมพ์เป็นภาษาไทยอยู่ สลับคีย์บอร์ดเป็นภาษาอังกฤษ แล้วลบช่องนี้ก่อน';
    const was = s;
    s = type(s, v);
    if (s !== was) {
      input.value = '';
      playSfx(s.level > was.level ? 'combo' : 'ok', sfxOn());
      updateHud();
      updateWords();
      flashPlus();
    }
  }
  function onInputKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); input.value = ''; }
  }

  function finish() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    clearTimeout(flashId);
    playSfx('end', sfxOn());
    const res = result(s);
    const r = guardedCommit(root, ctx, startId, () => {
      const w = finishFalling(ctx.data, res, today, Date.now());
      ctx.update(w.data);
      return w;
    });
    if (r === null) return;
    drawResult(res, r.awarded, r.raw);
  }

  // Quit from the pause menu grades what happened so far like a normal finish; nothing caught or missed -> nothing recorded.
  function quit() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    clearTimeout(flashId);
    const res = result(s);
    if (res.caughtIds.length + res.missedIds.length > 0) {
      if (guardedCommit(root, ctx, startId, () => { ctx.update(finishFalling(ctx.data, res, today, Date.now()).data); return true; }) === null) return;
    }
    ctx.navigate('home');
  }

  function drawResult(res, awarded, raw) {
    const byEn = new Map(pool.map((w) => [w.en, w]));
    const missedRows = res.missed.map((en) => {
      const w = byEn.get(en);
      return `<div class="rrow"><span>${esc(w ? w.emoji : '')} ${esc(en)}</span><b>${esc(w ? w.th : '')}</b></div>`;
    }).join('');
    root.innerHTML = `<div class="stage res-stage"><div class="res">
      <div class="res-score"><div class="big2">${res.caught}</div><p>คำที่จับได้ ระดับสูงสุด ${res.level}</p></div>
      <div class="res-rows">
        ${res.missed.length ? `<div class="rrow miss-h"><span>คำที่หลุดไป</span><b>${res.missed.length} คำ</b></div>${missedRows}` : '<div class="rrow"><span>ไม่มีคำที่หลุดไป</span><b>-</b></div>'}
        ${resultFooterHtml(awarded, raw)}
      </div></div></div>`;
    root.querySelector('[data-again]').focus({ preventScroll: true });
  }

  function pauseGame() {
    if (paused || finished) return;
    paused = true;
  }
  function resumeGame() {
    if (!paused || menuOpen || finished) return;
    paused = false;
    s = resume(s, now());
  }
  function openMenu() {
    if (menuOpen || finished) return;
    menuOpen = true;
    pauseGame();
    root.querySelector('.stage').insertAdjacentHTML('beforeend', menuHtml());
    input.blur();
    root.querySelector('[data-resume]').focus({ preventScroll: true });
  }
  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    root.querySelector('.overlay')?.remove();
    resumeGame();
    input.focus({ preventScroll: true });
  }

  function onClick(e) {
    const t = e.target.closest('button');
    if (!t && !menuOpen && !finished && input && input.isConnected) input.focus({ preventScroll: true });
    if (!t || t.disabled) return;
    const d = t.dataset;
    if ('exit' in d) openMenu();
    else if ('resume' in d) closeMenu();
    else if ('quit' in d) quit();
    else if ('again' in d) start();
    else if ('home' in d) ctx.navigate('home');
  }
  function onKey(e) {
    if (!alive || !root.isConnected || finished) return;
    if (e.key === 'Escape') { e.preventDefault(); if (menuOpen) closeMenu(); else openMenu(); }
  }
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  // losing window focus opens the pause menu
  const unwatch = watchFocus({ onHide: pauseGame, onShow: resumeGame, onBlur: () => { if (alive && !finished) openMenu(); } });

  start();

  return () => {
    alive = false;
    cancelAnimationFrame(rafId);
    clearTimeout(flashId);
    if (input) { input.removeEventListener('input', onInput); input.removeEventListener('keydown', onInputKey); }
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    unwatch();
  };
}
