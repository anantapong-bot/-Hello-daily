import { todayLocal } from '../../core/dates.js';
import { createArcade, tick, answer, pause, resume, isOver, result, START_SECONDS } from '../../core/arcade.js';
import { finishArcade } from '../../core/play.js';
import { learnedItems, ARCADE_MIN_SEEN } from '../../core/modes.js';
import { playSfx, sfxEnabled } from '../../audio/sfx.js';
import { cancelSpeech } from '../../audio/speech.js';
import { esc, SPK_SVG } from '../components.js';
import { msg, pauseMenuHtml, guardedCommit, watchFocus, ARCADE_LOCKED_TEXT } from '../play-shell.js';
import { mediaQuery, prefersReducedMotion } from '../env.js';

const FLASH_MS = 350;
const TICK_MS = 100;

export const bestArcade = (data) => data.plays.filter((p) => p.mode === 'arcade').reduce((m, p) => Math.max(m, p.best), 0);
const clock = (sec) => { const t = Math.max(0, Math.ceil(sec)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const fmt = (n) => n.toLocaleString('en-US');

export function render(root, ctx) {
  const learned = learnedItems(ctx.data, ctx.items);
  if (learned.length < ARCADE_MIN_SEEN) return msg(root, ctx, ARCADE_LOCKED_TEXT);

  const today = todayLocal(); // fixed at start, like the daily round
  const byId = new Map(ctx.items.map((it) => [it.id, it]));
  const mm = mediaQuery();
  const reduced = prefersReducedMotion(mm);
  const sfxOn = () => sfxEnabled(ctx.data, mm);
  const now = () => performance.now(); // one time base for tick / answer / pause / resume
  const prevBest = bestArcade(ctx.data);
  const startId = ctx.data.id; // another player loaded mid-game must not receive this result

  let s = createArcade(learned, Math.random);
  if (isOver(s)) return msg(root, ctx, 'ตอนนี้ยังสร้างคำถามไม่ได้ ลองเล่นรอบประจำวันเพิ่มอีกหน่อย แล้วกลับมาใหม่');

  let alive = true;
  let finished = false;
  let menuOpen = false;
  let fb = null; // { question, chosen, ok, gained } while the answer flashes
  let timerId = null;
  let flashId = null;
  let speakToken = 0;
  let voiceMissing = false;
  let shownQ = s.question;

  const itemOf = (q) => byId.get(q.itemId);

  function say() {
    const item = itemOf(shownQ);
    const token = ++speakToken;
    Promise.resolve(ctx.speak(item.en, ctx.data.settings.rate)).then((r) => {
      if (!alive || token !== speakToken || r !== 'no-voice' || voiceMissing) return; // interrupted/timeout/blocked stay silent
      voiceMissing = true;
      draw();
    }, () => {});
  }

  function pips() {
    const on = Math.min(5, s.multiplier - 1);
    return Array.from({ length: 5 }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('');
  }

  function optionsHtml() {
    const q = fb ? fb.question : shownQ;
    return q.options.map((o, i) => {
      let cls = 'opt';
      let pop = '';
      if (fb) {
        if (i === q.answer) cls += ' ok';
        else if (i === fb.chosen) cls += ' bad';
        if (fb.ok && i === fb.chosen && !reduced && fb.gained > 0) pop = `<span class="pop">+${fb.gained}</span>`;
      }
      return `<button type="button" class="${cls}" data-choice="${i}" ${fb ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o)}</span>${pop}</button>`;
    }).join('');
  }

  function questionHtml() {
    const q = fb ? fb.question : shownQ;
    const item = itemOf(q);
    if (q.kind === 'listen') {
      return `<div class="ask">ฟังแล้วเลือกประโยคที่ได้ยิน</div>
        <button type="button" class="spk" data-play aria-label="ฟังอีกครั้ง">${SPK_SVG}</button>
        ${voiceMissing ? `<div class="vnote" role="status">ไม่มีเสียงภาษาอังกฤษ<b>${esc(item.en)}</b></div>` : ''}`;
    }
    return `<div class="ask">เลือกประโยคอังกฤษที่ตรงกับความหมาย</div><div class="th-q">${esc(item.th)}</div>`;
  }

  function hudHtml() {
    return `<div class="timer"><button type="button" class="exit" data-exit>ออก</button>
        <div class="tr"><i data-bar></i></div><b data-clock></b></div>
      <div class="combo"><div class="x" data-x></div><p data-streak></p><div class="pips" data-pips></div></div>
      <div class="score"><div class="l">คะแนน</div><div class="n" data-score></div>
        <div class="l">สถิติสูงสุด</div><div class="b" data-best></div></div>`;
  }

  function updateHud() {
    const q = (sel) => root.querySelector(sel);
    const frac = Math.max(0, Math.min(1, s.timeLeft / START_SECONDS));
    q('[data-bar]').style.width = `${frac * 100}%`;
    q('[data-bar]').classList.toggle('low', s.timeLeft <= 10);
    q('[data-clock]').textContent = clock(s.timeLeft);
    q('[data-x]').textContent = `x${s.multiplier}`;
    q('[data-streak]').textContent = `ถูกต่อเนื่อง ${s.streak} ข้อ`;
    q('[data-pips]').innerHTML = pips();
    q('[data-score]').textContent = fmt(s.score);
    q('[data-best]').textContent = fmt(Math.max(prevBest, s.score));
  }

  const menuHtml = () => pauseMenuHtml('เวลาหยุดนับแล้ว');

  function draw() {
    if (!alive) return;
    const focusPlay = document.activeElement && document.activeElement.hasAttribute && document.activeElement.hasAttribute('data-play');
    root.innerHTML = `<div class="stage arc">${hudHtml()}
      <div class="play"><div class="qa">${questionHtml()}</div><div class="opts">${optionsHtml()}</div></div>
      <div class="hint">กดเลข 1 ถึง 4 บนคีย์บอร์ดเพื่อตอบ</div>
      ${menuOpen ? menuHtml() : ''}</div>`;
    updateHud();
    if (menuOpen) root.querySelector('[data-resume]').focus({ preventScroll: true });
    else if (focusPlay) root.querySelector('[data-play]')?.focus({ preventScroll: true });
  }

  // Writes the (possibly partial) run. Returns { awarded, raw }, or null if the player changed (nothing written).
  function commit(res) {
    return guardedCommit(root, ctx, startId, () => {
      const r = finishArcade(ctx.data, res, today, Date.now());
      ctx.update(r.data);
      return r;
    });
  }

  function finish() {
    if (finished) return;
    finished = true;
    playSfx('end', sfxOn());
    const res = result(s);
    let done = { awarded: 0, raw: 0 };
    if (res.total > 0) {
      done = commit(res);
      if (done === null) return;
    }
    ctx.navigate('arcade-result', {
      score: res.score, prevBest, newRecord: res.score > prevBest, correct: res.correct, total: res.total,
      bestCombo: res.bestCombo, awarded: done.awarded, raw: done.raw,
    });
  }

  // Quit grades the answers so far exactly like a normal finish; zero answers records nothing.
  function quit() {
    if (finished) return;
    finished = true;
    const res = result(s);
    if (res.total > 0 && commit(res) === null) return;
    ctx.navigate('home');
  }

  function checkEnd() {
    if (!fb && !finished && isOver(s)) finish();
  }

  function choose(i) {
    if (!alive || fb || menuOpen || s.paused || finished || isOver(s) || !s.question) return;
    const q = s.question;
    const was = s;
    const next = answer(s, i, now());
    if (next === s) return;
    s = next;
    const ok = i === q.answer;
    const gained = s.score - was.score;
    // Sound inside the gesture handler (iOS needs it).
    if (ok) playSfx(s.multiplier > was.multiplier ? 'combo' : 'ok', sfxOn());
    else playSfx('bad', sfxOn());
    speakToken++; // an answer cuts any pending speech result
    fb = { question: q, chosen: i, ok, gained };
    draw();
    flashId = setTimeout(() => {
      flashId = null;
      fb = null;
      if (!alive) return;
      if (isOver(s)) return finish();
      shownQ = s.question;
      draw();
      if (shownQ.kind === 'listen') say();
    }, FLASH_MS);
  }

  function pauseGame() {
    if (s.paused || finished) return;
    s = pause(s, now());
    updateHud();
  }
  function resumeGame() {
    if (!s.paused || menuOpen || finished) return;
    s = resume(s, now());
  }

  function openMenu() {
    if (menuOpen || finished) return;
    menuOpen = true;
    pauseGame();
    draw();
  }
  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    resumeGame();
    draw();
  }

  function onClick(e) {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    const d = t.dataset;
    if ('choice' in d) choose(Number(d.choice));
    else if ('play' in d) say();
    else if ('exit' in d) openMenu();
    else if ('resume' in d) closeMenu();
    else if ('quit' in d) quit();
  }
  root.addEventListener('click', onClick);

  function onKey(e) {
    if (!alive || !root.isConnected) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); if (menuOpen) closeMenu(); else openMenu(); return; }
    if (menuOpen || s.paused) return;
    if (e.key >= '1' && e.key <= '4') {
      e.preventDefault();
      if (!e.repeat) choose(Number(e.key) - 1);
    } else if (e.key === ' ' && shownQ.kind === 'listen' && !fb) {
      e.preventDefault();
      if (!e.repeat) say();
    }
  }
  document.addEventListener('keydown', onKey);
  // losing window focus opens the pause menu
  const unwatch = watchFocus({ onHide: pauseGame, onShow: resumeGame, onBlur: () => { if (alive) openMenu(); } });

  draw();
  s = tick(s, now()); // the clock starts here, on the first tick
  timerId = setInterval(() => {
    if (!alive || finished) return;
    if (!s.paused && !isOver(s)) { s = tick(s, now()); updateHud(); }
    checkEnd();
  }, TICK_MS);
  if (shownQ.kind === 'listen') say();

  return () => {
    alive = false;
    cancelSpeech();
    clearInterval(timerId);
    clearTimeout(flashId);
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    unwatch();
  };
}
