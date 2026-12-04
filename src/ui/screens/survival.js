import { todayLocal } from '../../core/dates.js';
import {
  createSurvival, answer, isOver, result, restore, settleSavedRun, tagRun, untagRun, stageParams, MAX_HEARTS, STAGE_SIZE, HEART_RUN,
} from '../../core/survival.js';
import { finishSurvival } from '../../core/play.js';
import { learnedItems, ARCADE_MIN_SEEN } from '../../core/modes.js';
import { playSfx, sfxEnabled } from '../../audio/sfx.js';
import { cancelSpeech } from '../../audio/speech.js';
import { esc, SPK_SVG } from '../components.js';
import { msg, pauseMenuHtml, guardedCommit, watchFocus, ARCADE_LOCKED_TEXT } from '../play-shell.js';
import { mediaQuery, prefersReducedMotion } from '../env.js';
import { heartsHtml, railHtml } from '../survival-view.js';

const FLASH_MS = 350;

export const bestStageOf = (data) => (data && data.survival && data.survival.bestStage) || 0;

function bestStreak(answers) {
  let best = 0;
  let cur = 0;
  for (const a of answers) { cur = a.correct ? cur + 1 : 0; best = Math.max(best, cur); }
  return best;
}

export function render(root, ctx) {
  const learned = learnedItems(ctx.data, ctx.items);
  if (learned.length < ARCADE_MIN_SEEN) return msg(root, ctx, ARCADE_LOCKED_TEXT);

  const today = todayLocal(); // fixed at start, like the other fun modes
  const byId = new Map(ctx.items.map((it) => [it.id, it]));
  const mm = mediaQuery();
  const reduced = prefersReducedMotion(mm);
  const sfxOn = () => sfxEnabled(ctx.data, mm);
  const prevBest = bestStageOf(ctx.data); // best BEFORE this run
  const startId = ctx.data.id; // another player loaded mid-game must not receive this result
  const store = ctx.store;

  let alive = true;
  let stop = () => {}; // removes the listeners of the game phase

  // A saved run is only offered when it still fits the learned list; anything else is deleted without a word.
  let saved = null;
  const rawRun = store.loadRun();
  const text = rawRun === null ? null : untagRun(rawRun, startId); // another player's (or an old untagged) run is dropped
  if (rawRun !== null && text === null) store.clearRun();
  if (text !== null) {
    const r = restore(text, learned, Math.random);
    if (r && r.over) {
      // The page closed between the last answer and the game-over write: grade it now, once, then drop the run.
      const done = guardedCommit(root, ctx, startId, () => {
        const st = settleSavedRun(ctx.data, text, learned, Math.random, today, Date.now());
        if (!st) return null;
        if (st.data !== ctx.data) ctx.update(st.data);
        return st;
      });
      store.clearRun();
      if (done) {
        ctx.navigate('survival-over', {
          stage: done.result.stage, prevBest, newRecord: done.result.stage > prevBest, correct: done.result.correct,
          hearts: done.hearts, bestStreak: bestStreak(done.result.answers), awarded: done.awarded,
          raw: done.raw, runs: (ctx.data.survival && ctx.data.survival.runs) || 0,
        });
      }
      return undefined; // player-changed notice stays on screen otherwise
    }
    if (r && r.question && r.answers.length > 0) saved = r; else store.clearRun();
  }

  function offerResume() {
    root.innerHTML = `<div class="stage sv"><div class="sv-pick">
      <h3>มีเกมที่เล่นค้างอยู่</h3>${heartsHtml(saved.hearts)}
      <p>ด่าน ${saved.stage} · ตอบถูกแล้ว ${saved.correct} ข้อ</p>
      <button type="button" class="cta sign" data-continue>เล่นต่อ</button>
      <button type="button" class="cta quit" data-fresh>เริ่มใหม่</button></div></div>`;
    root.querySelector('[data-continue]').addEventListener('click', () => { if (alive) play(saved); });
    root.querySelector('[data-fresh]').addEventListener('click', () => { // the old run is dropped, not graded
      if (!alive) return;
      store.clearRun();
      start();
    });
    root.querySelector('[data-continue]').focus({ preventScroll: true });
  }

  function start() {
    const s = createSurvival(learned, Math.random);
    if (isOver(s)) return msg(root, ctx, 'ตอนนี้ยังสร้างคำถามไม่ได้ ลองเล่นรอบประจำวันเพิ่มอีกหน่อย แล้วกลับมาใหม่');
    play(s);
    return undefined;
  }

  function play(initial) {
    let s = initial;
    let finished = false;
    let menuOpen = false;
    let fb = null; // { question, chosen, ok } while the answer flashes
    let flashId = null;
    let speakToken = 0;
    let voiceMissing = false;
    let shownQ = s.question;
    const itemOf = (q) => byId.get(q.itemId);

    function say() {
      const item = itemOf(shownQ);
      const token = ++speakToken;
      Promise.resolve(ctx.speak(item.en, ctx.data.settings.rate, { multiplier: stageParams(s.stage).rate })).then((r) => {
        if (!alive || token !== speakToken || r !== 'no-voice' || voiceMissing) return; // interrupted/timeout/blocked stay silent
        voiceMissing = true;
        draw();
      }, () => {});
    }

    function optionsHtml() {
      const q = fb ? fb.question : shownQ;
      return q.options.map((o, i) => {
        let cls = 'opt';
        if (fb) {
          if (i === q.answer) cls += ' ok';
          else if (i === fb.chosen) cls += ' bad';
        }
        return `<button type="button" class="${cls}" data-choice="${i}" ${fb ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`;
      }).join('');
    }

    function questionHtml() {
      const q = fb ? fb.question : shownQ;
      const item = itemOf(q);
      const rate = +stageParams(s.stage).rate.toFixed(2);
      if (q.kind === 'listen') {
        return `<div class="ask">ฟังแล้วเลือกประโยคที่ได้ยิน${rate > 1 ? ` · เร็ว x${rate}` : ''}</div>
          <button type="button" class="spk" data-play aria-label="ฟังอีกครั้ง">${SPK_SVG}</button>
          ${voiceMissing ? `<div class="vnote" role="status">ไม่มีเสียงภาษาอังกฤษ<b>${esc(item.en)}</b></div>` : ''}`;
      }
      return `<div class="ask">เลือกประโยคอังกฤษที่ตรงกับความหมาย</div><div class="th-q">${esc(item.th)}</div>`;
    }

    function bonusText() {
      if (s.hearts >= MAX_HEARTS) return `ถูกติด ${s.run} ข้อ`;
      return `ถูกติด ${s.run} ข้อ · อีก ${HEART_RUN - (s.run % HEART_RUN)} ข้อได้ ♥`;
    }

    function draw() {
      if (!alive) return;
      const active = document.activeElement;
      const focusPlay = Boolean(active && active.hasAttribute && active.hasAttribute('data-play'));
      const q = fb ? fb.question : shownQ;
      root.innerHTML = `<div class="stage sv">
        <div class="svbar"><button type="button" class="exit" data-exit>พัก</button>${heartsHtml(s.hearts)}<span class="stbadge">ด่าน ${s.stage}</span></div>
        <div class="prog"><span>ถูก ${s.streakInStage}/${STAGE_SIZE} ถึงด่านถัดไป</span><span class="bonus">${esc(bonusText())}</span></div>
        ${railHtml(s.stage, s.streakInStage)}
        <div class="scrow"><span>ตอบถูก<b>${s.correct}</b></span><span>สถิติด่านสูงสุด<b>${Math.max(prevBest, s.stage)}</b></span></div>
        <div class="play"><div class="qa">${questionHtml()}</div><div class="opts">${optionsHtml()}</div></div>
        <div class="hint">กดเลข 1 ถึง ${q.options.length} เพื่อตอบ${q.kind === 'listen' ? ' · Space ฟังซ้ำ' : ''} · Esc พัก</div>
        ${menuOpen ? pauseMenuHtml('ไม่มีเวลาจำกัด พักได้เต็มที่') : ''}</div>`;
      if (menuOpen) root.querySelector('[data-resume]').focus({ preventScroll: true });
      else if (focusPlay) root.querySelector('[data-play]')?.focus({ preventScroll: true });
    }

    // Writes the (possibly partial) run. Returns { awarded, raw }, or null if the player changed (nothing written).
    function commit(res) {
      return guardedCommit(root, ctx, startId, () => {
        const r = finishSurvival(ctx.data, res, today, Date.now());
        if (r.data !== ctx.data) ctx.update(r.data);
        return r;
      });
    }

    function finish() {
      if (finished) return;
      finished = true;
      playSfx('end', sfxOn());
      const res = result(s);
      const done = commit(res);
      store.clearRun(); // only after the write (or the player-changed notice): a close before this keeps the over run
      if (done === null) return;
      ctx.navigate('survival-over', {
        stage: res.stage, prevBest, newRecord: res.stage > prevBest, correct: res.correct, hearts: s.hearts,
        bestStreak: bestStreak(res.answers), awarded: done.awarded, raw: done.raw, runs: bestRuns(),
      });
    }
    const bestRuns = () => (ctx.data.survival && ctx.data.survival.runs) || 0;

    // Quit grades the answers so far exactly like a normal finish; zero answers records nothing.
    function quit() {
      if (finished) return;
      finished = true;
      const done = commit(result(s));
      store.clearRun();
      if (done === null) return;
      ctx.navigate('home');
    }

    function choose(i) {
      if (!alive || fb || menuOpen || finished || isOver(s) || !s.question) return;
      const q = s.question;
      const was = s;
      const next = answer(s, i, learned, Math.random);
      if (next === s) return;
      s = next;
      const ok = i === q.answer;
      // Sound inside the gesture handler (iOS needs it).
      playSfx(ok ? (s.stage > was.stage ? 'combo' : 'ok') : 'bad', sfxOn());
      speakToken++; // an answer cuts any pending speech result
      cancelSpeech();
      store.saveRun(tagRun(startId, s)); // an over run is saved too; finish() clears it after the write
      fb = { question: q, chosen: i, ok };
      draw();
      flashId = setTimeout(() => {
        flashId = null;
        fb = null;
        if (!alive || finished) return undefined;
        if (isOver(s)) return finish();
        shownQ = s.question;
        draw();
        if (shownQ.kind === 'listen' && !menuOpen) say();
        return undefined;
      }, reduced ? 0 : FLASH_MS);
    }

    function openMenu() {
      if (menuOpen || finished) return;
      menuOpen = true;
      speakToken++;
      cancelSpeech();
      draw();
    }
    function closeMenu() {
      if (!menuOpen) return;
      menuOpen = false;
      draw();
      if (!fb && shownQ.kind === 'listen') say();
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
      if (!alive || finished || !root.isConnected) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); if (menuOpen) closeMenu(); else openMenu(); return; }
      if (menuOpen) return;
      if (e.key >= '1' && e.key <= '4') {
        e.preventDefault();
        if (!e.repeat) choose(Number(e.key) - 1);
      } else if (e.key === ' ' && shownQ.kind === 'listen' && !fb) {
        e.preventDefault();
        if (!e.repeat) say();
      }
    }
    document.addEventListener('keydown', onKey);
    // hiding the tab or losing window focus opens the pause menu (nothing is timed, so this only stops the audio)
    const unwatch = watchFocus({ onHide: openMenu, onShow: () => {}, onBlur: () => { if (alive) openMenu(); } });

    stop = () => {
      clearTimeout(flashId);
      root.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      unwatch();
    };
    draw();
    if (shownQ.kind === 'listen') say();
  }

  if (saved) offerResume(); else start();

  return () => {
    alive = false;
    cancelSpeech();
    stop();
  };
}
