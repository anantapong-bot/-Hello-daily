import { todayLocal } from '../../core/dates.js';
import { makeBoard, selectCard, clearMismatch, isBoardDone, boardResult, partialBoardResult, BOARD_WORDS } from '../../core/pairs.js';
import { finishPairs } from '../../core/play.js';
import { availableWords, PAIRS_MIN_WORDS } from '../../core/modes.js';
import { playSfx, sfxEnabled } from '../../audio/sfx.js';
import { cancelSpeech } from '../../audio/speech.js';
import { esc, SPK_SVG } from '../components.js';
import { msg, guardedCommit, resultFooterHtml, WORDS_LOCKED_TEXT, VOCAB_FAILED_TEXT } from '../play-shell.js';
import { mediaQuery, announce } from '../env.js';

const MISS_MS = 600;

// The six available words with the lowest box (never-played words count as -1); ties broken at random.
export function pickBoardWords(data, available, rng) {
  const box = (w) => (data.cards[w.id] ? data.cards[w.id].box : -1);
  const keyed = available.map((w) => ({ w, r: rng() }));
  keyed.sort((a, b) => box(a.w) - box(b.w) || a.r - b.r);
  return keyed.slice(0, BOARD_WORDS).map((k) => k.w);
}

export function render(root, ctx) {
  if (ctx.vocabFailed) return msg(root, ctx, VOCAB_FAILED_TEXT);
  if (availableWords(ctx.data, ctx.items, ctx.vocab).length < PAIRS_MIN_WORDS) return msg(root, ctx, WORDS_LOCKED_TEXT);

  const today = todayLocal(); // fixed at start, like the daily round
  const mm = mediaQuery();
  const sfxOn = () => sfxEnabled(ctx.data, mm);
  const startId = ctx.data.id; // another player loaded mid-game must not receive this result

  let alive = true;
  let board = null;
  let result = null; // { moves, clean, awarded } once finished
  let missId = null;
  let finished = false;
  let lastTap = -1;

  function start() {
    clearTimeout(missId);
    missId = null;
    finished = false;
    result = null;
    lastTap = -1;
    cancelSpeech();
    const words = pickBoardWords(ctx.data, availableWords(ctx.data, ctx.items, ctx.vocab), Math.random);
    board = makeBoard(words, Math.random);
    draw();
  }

  const wordOf = (id) => board.words.find((w) => w.id === id);

  function cardHtml(c, i) {
    const w = wordOf(c.wordId);
    const sel = board.selected.includes(i);
    const cls = `pc${c.removed ? ' gone' : ''}${sel && board.pending ? ' bad' : sel ? ' sel' : ''}`;
    const inner = c.kind === 'en'
      ? `<span class="spk" aria-hidden="true">${SPK_SVG}</span><span class="pw">${esc(w.en)}</span>`
      : `<span class="em" aria-hidden="true">${esc(w.emoji)}</span><span class="pw">${esc(w.th)}</span>`;
    return `<button type="button" class="${cls}" data-card="${i}" ${c.removed ? 'disabled aria-hidden="true" tabindex="-1"' : ''} aria-pressed="${sel}">${inner}</button>`;
  }

  function drawBoard() {
    const matched = board.cards.filter((c) => c.removed).length / 2;
    root.innerHTML = `<div class="stage prs">
      <div class="timer"><button type="button" class="exit" data-exit>ออก</button>
        <div class="tr"><i style="width:${(matched / BOARD_WORDS) * 100}%"></i></div><b>${matched}/${BOARD_WORDS}</b></div>
      <div class="prs-sc"><span>จับคู่แล้ว<b>${matched}</b></span><span>พลาด<b>${board.moves - matched}</b></span></div>
      <div class="pairs">${board.cards.map(cardHtml).join('')}</div>
      <div class="hint">แตะคำอังกฤษ แล้วแตะความหมายที่ตรงกัน แตะคำอังกฤษจะมีเสียงอ่าน</div></div>`;
    const target = root.querySelector(`.pc[data-card="${lastTap}"]:not(.gone)`) || root.querySelector('.pc:not(.gone)');
    if (target) target.focus({ preventScroll: true });
  }

  function drawResult() {
    const r = result;
    root.innerHTML = `<div class="stage res-stage"><div class="res">
      <div class="res-score"><div class="big2">${r.clean}/${BOARD_WORDS}</div><p>คำที่จับคู่ได้ในครั้งเดียว</p></div>
      <div class="res-rows">
        ${board.words.map((w) => `<div class="rrow"><span>${esc(w.emoji)} ${esc(w.en)}</span><b>${esc(w.th)}</b></div>`).join('')}
        <div class="rrow"><span>จำนวนครั้งที่แตะจับคู่</span><b>${r.moves}</b></div>
        ${resultFooterHtml(r.awarded, r.raw)}
      </div></div></div>`;
    root.querySelector('[data-again]').focus({ preventScroll: true });
  }

  function draw() {
    if (!alive) return;
    if (result) drawResult(); else drawBoard();
  }

  function finish() {
    if (finished) return;
    finished = true;
    const res = boardResult(board);
    const r = guardedCommit(root, ctx, startId, () => {
      const w = finishPairs(ctx.data, res, today, Date.now());
      ctx.update(w.data);
      return w;
    });
    if (r === null) return;
    const clean = res.perWord.filter((w) => w.clean).length;
    result = { moves: res.moves, clean, awarded: r.awarded, raw: r.raw };
    playSfx('end', sfxOn());
    draw();
  }

  // Exit mid-board: grade only words that were involved in an attempt; none touched -> nothing recorded.
  function quit() {
    if (finished) return;
    finished = true;
    clearTimeout(missId);
    const res = partialBoardResult(board);
    if (res.perWord.length > 0) {
      if (guardedCommit(root, ctx, startId, () => { ctx.update(finishPairs(ctx.data, res, today, Date.now()).data); return true; }) === null) return;
    }
    ctx.navigate('home');
  }

  function tap(i) {
    if (!alive || finished || !board) return;
    const was = board;
    const card = was.cards[i];
    const next = selectCard(was, i);
    if (next === was || !card) return;
    board = next;
    lastTap = i;
    const hadSel = was.selected.length === 1 && !was.pending;
    const note = board.pending ? 'ยังไม่ใช่ ลองใหม่' : hadSel && board.selected.length === 0 ? 'จับคู่ถูก' : '';
    if (note) announce(note);
    if (card.kind === 'en') {
      Promise.resolve(ctx.speak(wordOf(card.wordId).en, ctx.data.settings.rate)).catch(() => {}); // non-spoken results stay silent
    }
    if (board.pending) {
      playSfx('bad', sfxOn());
      clearTimeout(missId);
      missId = setTimeout(() => {
        missId = null;
        if (!alive || !board.pending) return;
        board = clearMismatch(board);
        draw();
      }, MISS_MS);
    } else if (board.selected.length === 0) {
      playSfx('ok', sfxOn());
    }
    if (isBoardDone(board)) return finish();
    draw();
  }

  function onClick(e) {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    const d = t.dataset;
    if ('card' in d) tap(Number(d.card));
    else if ('exit' in d) quit();
    else if ('again' in d) start();
    else if ('home' in d) ctx.navigate('home');
  }
  root.addEventListener('click', onClick);

  start();

  return () => {
    alive = false;
    cancelSpeech();
    clearTimeout(missId);
    root.removeEventListener('click', onClick);
  };
}
