import { todayLocal } from '../../core/dates.js';
import { pickRound } from '../../core/picker.js';
import { createRound, currentTask, apply, progress, outcomes, isArrangeCorrect, finishRound, hasFutureRound, tooSoon } from '../../core/round.js';
import { pointsForRound } from '../../core/points.js';
import { setRate, recentAccuracy } from '../../core/playerdata.js';
import { esc, routeHtml, SPK_SVG, keyAction } from '../components.js';
import { guardedCommit, msg } from '../play-shell.js';
import { shuffle } from '../../core/random.js';

export const CLOCK_BACK_NOTICE = 'เครื่องนี้ตั้งวันที่ย้อนหลัง มีรอบที่บันทึกไว้เป็นวันหลังจากวันนี้แล้ว รอบนี้จะนับเป็นวันที่ตามนาฬิกาเครื่อง ถ้าไม่ตั้งใจ ให้ตั้งวันที่เครื่องให้ถูกก่อน';
const STEP_LABEL = { read: 'อ่าน', listen: 'ฟัง', arrange: 'เรียงคำ' };

export function render(root, ctx) {
  const startId = ctx.data.id;
  const today = todayLocal(); // fixed at round start; reused by finishRound (day rollover)
  if (ctx.data.rounds.some((r) => r.date === today)) {
    return msg(root, ctx, 'ทำรอบวันนี้แล้ว');
  }
  const ids = pickRound({
    cards: ctx.data.cards,
    items: ctx.items,
    today,
    recentAccuracy: recentAccuracy(ctx.data.recentAnswers),
    rng: Math.random,
  });
  if (ids.length < 1) {
    return msg(root, ctx, 'ยังไม่มีประโยคสำหรับรอบนี้');
  }

  const byId = new Map(ctx.items.map((it) => [it.id, it]));
  let rs = createRound(ids);
  let ui = null; // per-task UI state, rebuilt whenever the task changes
  let uiPos = -1;
  let voiceNoticeShown = false;
  let finished = false;
  let alive = true;
  let speakToken = 0;
  let changedAt = 0; // when the task last changed (double-tap guard)
  const clockBack = hasFutureRound(ctx.data, today);

  function setupUi(task, item) {
    if (task.step === 'listen') {
      return { wrong: false, choices: shuffle([item.en, ...item.foils]), voiceNotice: false };
    }
    if (task.step === 'arrange') {
      const chips = shuffle([...item.en.split(' '), ...item.distractors].map((text, id) => ({ id, text })));
      return { wrong: false, chips, placed: [], voiceNotice: false };
    }
    return { wrong: false, shown: false, voiceNotice: false };
  }

  function say(text, rate) {
    const token = ++speakToken;
    ctx.speak(text, rate).then((r) => {
      if (!alive || token !== speakToken || r !== 'no-voice' || voiceNoticeShown) return; // 'interrupted' and 'timeout' stay silent
      voiceNoticeShown = true;
      if (ui) ui.voiceNotice = true;
      draw();
    });
  }

  function finish() {
    if (finished) return;
    finished = true;
    const outs = outcomes(rs);
    // Another tab may have loaded a different player mid-round: then nothing is written.
    const saved = guardedCommit(root, ctx, startId, () => {
      ctx.update(finishRound(ctx.data, rs, ctx.items, today, Date.now()));
      return true;
    });
    if (saved === null) return;
    ctx.navigate('summary', { outcomes: outs, points: pointsForRound(outs), today });
  }

  function advance(event) {
    rs = apply(rs, event);
    draw();
  }

  function rateToggle() {
    const slow = ctx.data.settings.rate === 'slow';
    return `<div class="speed" role="group" aria-label="ความเร็วเสียง">
      <button type="button" data-rate="slow" class="${slow ? 'on' : ''}" aria-pressed="${slow}">ช้า</button>
      <button type="button" data-rate="normal" class="${slow ? '' : 'on'}" aria-pressed="${!slow}">ปกติ</button>
    </div>`;
  }

  function banner(item) {
    return `<div class="banner" role="alert"><b>ยังไม่ใช่นะ ไม่เป็นไร</b><span class="ans">${esc(item.en)}</span></div>`;
  }

  function body(task, item) {
    if (task.step === 'read') {
      return {
        mid: `<div class="stack">
          <div><div class="sign"><div class="en">${esc(item.en)}</div></div>
          <button type="button" class="strip" data-reveal aria-expanded="${ui.shown}">${ui.shown ? esc(item.th) : 'แตะเพื่อดูคำแปล'}</button></div>
          <div class="center"><button type="button" class="spk" data-play aria-label="ฟังประโยค">${SPK_SVG}</button>${rateToggle()}</div>
        </div>`,
        bot: '<button type="button" class="cta" data-next>ต่อไป</button>',
      };
    }
    if (task.step === 'listen') {
      const opts = ui.choices.map((c, i) =>
        `<button type="button" class="opt" data-choice="${i}" ${ui.wrong ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(c)}</span></button>`).join('');
      return {
        mid: `<div class="ask">ฟังแล้วเลือกประโยคที่ได้ยิน</div>
          <div class="center"><button type="button" class="spk" data-play aria-label="ฟังประโยค">${SPK_SVG}</button>${rateToggle()}</div>
          <div class="opts">${opts}</div>
          ${ui.wrong ? banner(item) : ''}`,
        bot: ui.wrong ? '<button type="button" class="cta" data-next>ต่อไป</button>' : '<div class="hint">กดเลข 1 2 3 บนคีย์บอร์ดเพื่อตอบ</div>',
      };
    }
    const placedIds = new Set(ui.placed);
    const answer = ui.placed.map((id) => {
      const c = ui.chips.find((x) => x.id === id);
      return `<button type="button" class="key used" data-remove="${id}" ${ui.wrong ? 'disabled' : ''}>${esc(c.text)}</button>`;
    }).join('');
    const pool = ui.chips.map((c) =>
      `<button type="button" class="key${placedIds.has(c.id) ? ' ghost' : ''}" data-add="${c.id}" ${placedIds.has(c.id) || ui.wrong ? 'disabled' : ''}>${esc(c.text)}</button>`).join('');
    return {
      mid: `<div class="th-prompt">${esc(item.th)}</div>
        <div class="sub">เรียงคำให้เป็นประโยค</div>
        <div class="answer" aria-label="คำตอบของคุณ">${answer}</div>
        <div class="pool">${pool}</div>
        ${ui.wrong ? banner(item) : '<button type="button" class="shadow" data-slow>พูดตามแล้วเทียบด้วยหู</button>'}`,
      bot: ui.wrong
        ? '<button type="button" class="cta" data-next>ต่อไป</button>'
        : `<button type="button" class="cta" data-check ${ui.placed.length ? '' : 'disabled'}>ตรวจคำตอบ</button>`,
    };
  }

  function draw(focusSel) {
    if (!alive) return;
    const task = currentTask(rs);
    if (!task) return finish();
    const item = byId.get(task.itemId);
    if (rs.pos !== uiPos) {
      uiPos = rs.pos;
      changedAt = Date.now();
      ui = setupUi(task, item);
      if (task.step === 'listen') say(item.en, ctx.data.settings.rate); // iOS may block: speaker button stays visible
    }
    const p = progress(rs);
    const at = p.retrying ? p.total : p.index - 1;
    const { mid, bot } = body(task, item);
    root.innerHTML = `<div class="screen play">
      <div class="top">${routeHtml(p.total, at)}
        <div class="meta"><span>${p.retrying ? '<span class="retry">ลองอีกครั้ง</span>' : `ข้อ ${p.index} จาก ${p.total}`}</span><span class="badge">${STEP_LABEL[task.step]}</span></div>
      </div>
      <div class="mid">${clockBack ? `<div class="notice-inline">${CLOCK_BACK_NOTICE}</div>` : ''}${ui.voiceNotice ? '<div class="notice-inline">ไม่พบเสียงอังกฤษในเครื่องนี้</div>' : ''}${mid}</div>
      <div class="bot">${bot}</div>
    </div>`;
    bind(root.firstElementChild, task, item, rs.pos);
    const primary = focusSel
      || (task.step === 'listen' && !ui.wrong ? '[data-play]' : task.step === 'arrange' && !ui.wrong ? '[data-check]:not([disabled]), .answer' : '[data-next]');
    const f = root.querySelector(primary);
    if (f) { if (f.classList.contains('answer')) f.tabIndex = -1; f.focus({ preventScroll: true }); }
  }

  function check(item) {
    if (!ui.placed.length || ui.wrong) return;
    const words = ui.placed.map((id) => ui.chips.find((c) => c.id === id).text);
    if (isArrangeCorrect(words, item.en)) advance({ type: 'answer', correct: true });
    else { ui.wrong = true; changedAt = Date.now(); draw(); }
  }

  function choose(i, item) {
    if (ui.wrong || i < 0 || i >= ui.choices.length) return;
    if (ui.choices[i] === item.en) advance({ type: 'answer', correct: true });
    else { ui.wrong = true; changedAt = Date.now(); draw(); } // stamp: a double tap must not skip the banner
  }

  function bind(el, task, item, pos) {
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || t.disabled) return;
      const d = t.dataset;
      if (pos !== rs.pos) return; // stale element from an earlier task
      if ('next' in d && tooSoon(changedAt, Date.now())) return; // second half of a double tap
      if ('reveal' in d) {
        ui.shown = !ui.shown;
        if (ui.shown) rs = apply(rs, { type: 'reveal' });
        draw();
      } else if ('play' in d) say(item.en, ctx.data.settings.rate);
      else if ('slow' in d) say(item.en, 'slow');
      else if ('rate' in d) {
        ctx.update(setRate(ctx.data, d.rate, Date.now()));
        draw();
      } else if ('choice' in d) choose(Number(d.choice), item);
      else if ('add' in d) { ui.placed.push(Number(d.add)); draw(`[data-remove="${d.add}"]`); }
      else if ('remove' in d) { ui.placed = ui.placed.filter((id) => id !== Number(d.remove)); draw(`[data-add="${d.remove}"]`); }
      else if ('check' in d) check(item);
      else if ('next' in d) {
        if (task.step === 'read') advance({ type: 'next' });
        else advance({ type: 'answer', correct: false }); // only reachable after a wrong answer
      }
    });
  }

  let spaceHandled = false;
  function onKeyUp(e) {
    if (e.key === ' ' && spaceHandled) { spaceHandled = false; e.preventDefault(); }
  }

  function onKey(e) {
    if (!alive || !root.isConnected) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const t = e.target;
    if (t && t.nodeType === 1 && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    const task = currentTask(rs);
    if (!task) return;
    const item = byId.get(task.itemId);
    const step = ui.wrong ? 'banner' : task.step;
    const act = keyAction(e.key, step);
    if (!act) return;
    if (e.repeat && (act === 'confirm' || act === 'replay')) { e.preventDefault(); return; }
    e.preventDefault(); // Space would scroll; Enter would also click a focused button
    if (e.key === ' ') spaceHandled = true; // keyup must not click a focused button either (Firefox/Safari)
    if (act === 'confirm') {
      if (tooSoon(changedAt, Date.now()) && (task.step === 'read' || ui.wrong)) return; // double press
      if (task.step === 'read') advance({ type: 'next' });
      else if (ui.wrong) advance({ type: 'answer', correct: false });
      else check(item);
    } else if (act === 'undo') {
      if (ui.placed.length) { const id = ui.placed.pop(); draw(`[data-add="${id}"]`); }
    } else if (act === 'replay') say(item.en, ctx.data.settings.rate);
    else choose(Number(act.slice(7)), item);
  }
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);

  draw();
  return () => {
    alive = false;
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKeyUp);
  };
}
