import { TIERS, tierInfo } from '../../core/tier.js';
import { UNKNOWN, createFlow, answerQuestion, isDone, flowResult, applyPlacement } from '../../core/placement-flow.js';
import { esc, routeHtml, SPK_SVG } from '../components.js';
import { guardedCommit } from '../play-shell.js';

const NOTE = 'Tier เป็นค่าประมาณจากการเล่น ไม่ใช่ผลสอบรับรอง';
const ADVANCE_MS = 300;

// States: intro -> question x15 -> result. params.retake = opened from the profile.
export async function loadPlacement() {
  const res = await fetch('content/placement.json');
  if (!res.ok) throw new Error(`placement: ${res.status}`);
  return res.json();
}

export function render(root, ctx) {
  const startId = ctx.data.id;
  const retake = Boolean(ctx.params && ctx.params.retake);
  let alive = true;
  let timer = null;
  let flow = null;
  let questions = null;
  let selected = null; // option index picked on the open question (UNKNOWN allowed)
  let speakToken = 0;
  let textShown = false; // listen prompt shown as text because speech is unavailable
  let voiceNotice = false;
  let hintTap = false;
  let keyHandler = null;

  const setKeys = (fn) => {
    if (keyHandler) document.removeEventListener('keydown', keyHandler);
    keyHandler = fn;
    if (fn) document.addEventListener('keydown', fn);
  };
  const clearTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const focus = (sel) => { const f = root.querySelector(sel); if (f) f.focus({ preventScroll: true }); };

  function intro() {
    setKeys(null);
    const nick = ctx.data.nickname;
    root.innerHTML = `<div class="screen play">
      <div class="top">${retake ? '' : `${routeHtml(3, 1)}<div class="meta"><span>ขั้นตั้งต้น 2 จาก 3</span><span class="badge">วัดระดับ</span></div>`}</div>
      <div class="mid">
        <h1 class="big">${retake ? 'สอบวัดระดับอีกครั้ง' : `สวัสดี ${esc(nick)} มาวัดระดับกัน`}</h1>
        <p class="lead">ข้อสอบสั้น ราว 5 นาที 15 ข้อ ฟังและอ่านประโยคง่าย ๆ ไม่มีโทษ ถ้าไม่แน่ใจเลือก "ไม่รู้" ได้ เกมจะเริ่มให้พอดีกับคุณ</p>
        <div class="tier alt"><div class="lbl">ผลที่ได้</div>
          <div class="big2">Tier ${retake ? 'ใหม่ของคุณ' : 'เริ่มต้นของคุณ'} และเป้าหมายแรกที่ A2</div></div>
        <div class="note">ผลเป็นค่าประมาณจากเกม ไม่ใช่ผลสอบรับรอง${retake ? ' Tier ที่แสดงจะไม่ลดลงจากเดิม' : ''}</div>
      </div>
      <div class="bot">
        <button type="button" class="cta sign" data-start>เริ่มสอบวัดระดับ</button>
        <button type="button" class="link back" data-skip>${retake ? 'กลับไปหน้าโปรไฟล์' : 'ข้ามไปก่อน'}</button>
        ${retake ? '' : '<div class="note c">ถ้าข้าม เกมจะเริ่มที่ Bronze (A1) สอบวัดระดับทีหลังได้จากหน้าโปรไฟล์</div>'}
      </div>
    </div>`;
    root.querySelector('[data-start]').addEventListener('click', start);
    root.querySelector('[data-skip]').addEventListener('click', () => {
      if (retake) return ctx.navigate('profile');
      // not trapped: Bronze now, retake later
      if (guardedCommit(root, ctx, startId, () => { ctx.update(applyPlacement(ctx.data, 1, Date.now()).data); return true; }) === null) return;
      ctx.navigate('home');
    });
    focus('[data-start]');
  }

  async function start() {
    const btn = root.querySelector('[data-start]');
    if (btn) btn.disabled = true;
    try {
      questions = await loadPlacement();
    } catch {
      if (!alive) return;
      root.innerHTML = '<div class="msg"><p>โหลดข้อสอบไม่สำเร็จ ลองใหม่อีกครั้ง</p><button type="button" class="cta" data-again>ลองใหม่</button></div>';
      root.querySelector('[data-again]').addEventListener('click', intro);
      focus('[data-again]');
      return;
    }
    if (!alive) return;
    flow = createFlow(questions);
    question();
  }

  function say(item, fromTap) {
    const token = ++speakToken;
    ctx.speak(item.prompt, 'normal').then((r) => {
      if (!alive || token !== speakToken) return;
      // text fallback only on a definite 'no-voice' (speech.js already waited for the voice list);
      // 'interrupted', 'timeout' and 'spoken' show nothing
      if (r === 'no-voice') { voiceNotice = true; textShown = true; }
      else if (r === 'blocked') { if (fromTap) textShown = true; else hintTap = true; }
      else return;
      if (flow && flow.items[flow.pos] === item) paint(item, false);
    });
  }

  function question() {
    clearTimer();
    selected = null;
    textShown = false;
    voiceNotice = false;
    hintTap = false;
    const item = flow.items[flow.pos];
    paint(item, true);
    if (item.type === 'listen') say(item, false);
  }

  function paint(item, first) {
    const q = flow.pos;
    const locked = selected !== null;
    const listen = item.type === 'listen';
    const opts = item.options.concat(['ไม่รู้']).map((o, i) => {
      const val = i === item.options.length ? UNKNOWN : i;
      const unknown = val === UNKNOWN;
      return `<button type="button" class="opt${unknown ? ' unk' : ''}${selected === val ? ' picked' : ''}" data-choice="${val}" aria-pressed="${selected === val}" ${locked ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`;
    }).join('');
    const prompt = listen
      ? `<div class="ask">ฟังแล้วเลือกประโยคที่ได้ยิน</div>
         <div class="center"><button type="button" class="spk" data-play aria-label="ฟังประโยค">${SPK_SVG}</button></div>
         ${voiceNotice ? '<div class="notice-inline">ไม่พบเสียงอังกฤษในเครื่องนี้</div>' : ''}
         ${hintTap && !textShown ? '<div class="notice-inline">แตะปุ่มลำโพงเพื่อฟังประโยค</div>' : ''}
         ${textShown ? `<div class="sign"><div class="en">${esc(item.prompt)}</div></div>` : ''}`
      : `<div class="ask">เลือกคำตอบที่ถูก</div><div class="sign"><div class="en">${esc(item.prompt)}</div></div>`;
    root.innerHTML = `<div class="screen play">
      <div class="top">${routeHtml(flow.items.length, q)}
        <div class="meta"><span>ข้อ ${q + 1} จาก ${flow.items.length}</span><span class="badge">${listen ? 'ฟัง' : 'อ่าน'}</span></div></div>
      <div class="mid">${prompt}<div class="opts">${opts}</div></div>
      <div class="bot"><button type="button" class="cta" data-next ${locked ? '' : 'disabled'}>ต่อไป</button>
        <div class="hint">กดเลข 1 ถึง 5 บนคีย์บอร์ดเพื่อตอบ</div></div>
    </div>`;
    const el = root.firstElementChild;
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || t.disabled) return;
      if ('choice' in t.dataset) pick(Number(t.dataset.choice), item);
      else if ('play' in t.dataset) say(item, true);
      else if ('next' in t.dataset) go(q);
    });
    if (first) {
      setKeys((e) => {
        if (!alive || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const n = Number(e.key);
        if (n >= 1 && n <= item.options.length + 1) {
          pick(n === item.options.length + 1 ? UNKNOWN : n - 1, item);
        } else if (e.key === 'Enter' && selected !== null) {
          e.preventDefault();
          go(q);
        }
      });
    }
    focus(locked ? '[data-next]' : listen && !textShown ? '[data-play]' : '.opt');
  }

  function pick(choice, item) {
    if (selected !== null || !flow || isDone(flow)) return; // fast double tap: first pick wins
    selected = choice;
    const q = flow.pos;
    paint(item, false);
    clearTimer();
    timer = setTimeout(() => go(q), ADVANCE_MS);
  }

  function go(q) {
    if (selected === null || q !== flow.pos) return; // already advanced
    clearTimer();
    speakToken++;
    flow = answerQuestion(flow, q, selected);
    if (isDone(flow)) return result();
    question();
  }

  function result() {
    setKeys(null);
    const { level } = flowResult(flow);
    const r = guardedCommit(root, ctx, startId, () => {
      const out = applyPlacement(ctx.data, level, Date.now());
      ctx.update(out.data);
      return out;
    });
    if (r === null) return;
    const shown = tierInfo(r.data);
    const est = TIERS[level - 1];
    const lowered = r.lowered
      ? `<p class="lead">รอบนี้วัดได้ราว ${esc(est.name)} (${esc(est.cefr)}) ต่ำกว่าที่เคยได้ เราเก็บระดับที่สูงกว่าไว้ให้ Tier จึงยังเป็น ${esc(shown.tier.name)} ไม่ลดลง</p>`
      : `<p class="lead">ผลรอบนี้อยู่ราวระดับ ${esc(est.cefr)} เกมจะเริ่มให้พอดีกับคุณ</p>`;
    root.innerHTML = `<div class="screen play">
      <div class="top">${routeHtml(flow.items.length, flow.items.length)}<div class="meta"><span>ครบ ${flow.items.length} ข้อแล้ว</span><span class="badge">วัดระดับ</span></div></div>
      <div class="mid">
        <h1 class="big">เสร็จแล้ว</h1>
        <div class="tier"><div class="lbl">Tier ของคุณตอนนี้</div>
          <div class="nm">${esc(shown.tier.name)}<span class="cf">${esc(shown.tier.cefr)}</span></div></div>
        ${lowered}
        <div class="note">${NOTE}</div>
      </div>
      <div class="bot"><button type="button" class="cta" data-home>ไปหน้าแรก</button></div>
    </div>`;
    root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
    focus('[data-home]');
  }

  intro();
  return () => {
    alive = false;
    clearTimer();
    setKeys(null);
  };
}
