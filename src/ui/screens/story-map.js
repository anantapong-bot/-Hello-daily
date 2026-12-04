import { STATIONS_PER_LINE, bestOf, stationOf, stationStates, currentStation, stars, lineProgress, barTarget } from '../../core/story.js';
import { LOAD_FAILED_TEXT } from '../../core/dialogue-view.js';
import { esc } from '../components.js';
import { msg, MAP_FAILED_TEXT } from '../play-shell.js';
import { mapLayout, mapSvg } from '../map-svg.js';
import { isDesktop, mediaQuery, announce } from '../env.js';

export const LOCKED_TEXT = 'ผ่านสถานีก่อนหน้าก่อน';
const NPC_LABEL = 'ฝรั่งในเกมพูดว่า';

const starsHtml = (n) => `<span class="sm-stars" role="img" aria-label="${n} ดาวจาก 3">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span>`;

// The first thing the foreigner in the dialogue says (English, as in the game). Empty when the dialogue lacks one.
function firstNpcLine(dlg) {
  const t = dlg && Array.isArray(dlg.turns) ? dlg.turns.find((x) => x && x.who === 'npc' && typeof x.en === 'string') : null;
  return t ? t.en : '';
}

// Params: { id?: stationId to select, fresh?: stationId that just unlocked (fills in once) }.
// Unlock state is recomputed from ctx.data on every draw; nothing is cached between draws.
export function render(root, ctx) {
  const all = ctx.dialogues || [];
  if (ctx.dialoguesFailed || !all.length) return msg(root, ctx, LOAD_FAILED_TEXT);
  if (ctx.storyMapFailed || !ctx.storyMap || !Array.isArray(ctx.storyMap.lines) || !ctx.storyMap.lines.length) return msg(root, ctx, MAP_FAILED_TEXT);
  const map = ctx.storyMap;
  const params = ctx.params || {};
  const mm = mediaQuery();
  let wide = isDesktop(mm);
  let selected = typeof params.id === 'string' && stationOf(map, params.id) ? params.id : null;
  let fresh = typeof params.fresh === 'string' ? params.fresh : null; // animate once, on the first draw only
  let lineId = null; // phone: line being shown (null = the line of the current station)
  let note = '';
  const dlgOf = (st) => all.find((d) => d.id === st.dialogueId) || null;

  function start(stId) {
    ctx.navigate('mission', { id: stId });
  }

  function pick(stId, states) {
    const st = stationOf(map, stId);
    if (!st) return;
    if (states[stId] === 'locked') { note = LOCKED_TEXT; announce(note); } else { note = ''; selected = stId; }
    draw();
    const el = root.querySelector(`[data-station="${CSS.escape(stId)}"]`);
    if (el && typeof el.focus === 'function') el.focus({ preventScroll: true });
  }

  function wire(states) {
    for (const el of root.querySelectorAll('[data-station]')) {
      const id = el.getAttribute('data-station');
      el.addEventListener('click', () => pick(id, states));
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(id, states); } });
    }
    for (const b of root.querySelectorAll('[data-line-tab]')) {
      b.addEventListener('click', () => { lineId = Number(b.getAttribute('data-line-tab')); selected = null; note = ''; draw(); });
    }
    const go = root.querySelector('[data-go]');
    if (go) go.addEventListener('click', () => start(go.getAttribute('data-go')));
    const back = root.querySelector('[data-back]');
    if (back) back.addEventListener('click', () => ctx.navigate('home'));
  }

  function draw() {
    const states = stationStates(ctx.data, map, all);
    const cur = currentStation(ctx.data, map, all);
    const allDone = cur === null && Object.values(states).length > 0 && Object.values(states).every((v) => v === 'done');
    // Default selection: the current station; with everything done, the last station.
    const fallback = cur || (allDone ? map.lines[map.lines.length - 1].stations.slice(-1)[0].id : map.lines[0].stations[0].id);
    const selId = selected && stationOf(map, selected) ? selected : fallback;
    const sel = stationOf(map, selId);
    const dlg = dlgOf(sel);
    const state = states[selId] || 'locked';
    const anim = fresh;
    fresh = null;
    const live = `<p class="sm-note">${esc(note)}</p>`;
    const head = `<header class="sm-head"><button type="button" class="sm-back" data-back aria-label="กลับหน้าแรก">‹</button><h2>แผนที่ภารกิจ</h2></header>`;
    const prog = lineProgress(ctx.data, map, all);

    if (wide) {
      const svg = mapSvg(mapLayout(map, 'horizontal'), states, map, { fresh: anim, selected: selId });
      root.innerHTML = `<div class="sm sm-wide">${head}<div class="sm-body"><div class="sm-map">${svg}</div>${panelHtml(sel, dlg, state, bestOf(ctx.data, sel.dialogueId))}</div>${live}</div>`;
    } else {
      const showLine = lineId !== null && map.lines.some((l) => l.id === lineId) ? lineId : sel.line;
      const L = map.lines.find((l) => l.id === showLine) || map.lines[0];
      const tabs = map.lines.map((l, i) => {
        const p = prog.find((x) => x.line === l.id) || { done: 0 };
        return `<button type="button" class="sm-tab${l.id === L.id ? ' on' : ''}" data-line-tab="${l.id}" aria-pressed="${l.id === L.id}" style="--lc:${esc(l.color)}"><b>${i + 1}</b><small>${p.done}/${STATIONS_PER_LINE}</small></button>`;
      }).join('');
      const svg = mapSvg(mapLayout(map, 'vertical'), states, map, { only: L.id, fresh: anim, selected: sel.line === L.id ? selId : undefined });
      const bt = barTarget(states, map, L.id, sel.line === L.id ? selId : null);
      const target = bt.station;
      const bar = bt.action === 'locked'
        ? `<button type="button" class="cta off sm-go" disabled>${esc(LOCKED_TEXT)}</button>`
        : `<button type="button" class="cta sign sm-go" data-go="${esc(target.id)}">${bt.action === 'replay' ? 'เล่นซ้ำ' : 'เริ่มภารกิจ'} ${esc(target.label)}</button>`;
      root.innerHTML = `<div class="sm sm-phone">${head}<p class="sm-line" style="color:${esc(L.color)}">${esc(L.name)}</p>
        <nav class="sm-tabs" aria-label="เลือกสาย">${tabs}</nav>
        <div class="sm-map">${svg}</div>${live}<div class="sm-bar">${bar}</div></div>`;
    }
    wire(states);
  }

  function panelHtml(sel, dlg, state, best) {
    const n = stars(best);
    const line = firstNpcLine(dlg);
    const cta = state === 'locked'
      ? `<button type="button" class="cta off" disabled>${esc(LOCKED_TEXT)}</button>`
      : `<button type="button" class="cta sign" data-go="${esc(sel.id)}">${state === 'done' ? 'เล่นภารกิจนี้อีกครั้ง' : 'เริ่มภารกิจนี้'}</button>`;
    return `<aside class="sm-panel" aria-label="รายละเอียดด่าน"><small style="color:${esc(sel.color)}">${esc(sel.lineName)}</small>
      <h3>${esc(sel.label)}</h3><small class="sm-en">${esc(sel.sub)}</small>
      ${dlg ? `<p class="sm-set">${esc(dlg.setting)}</p>` : ''}
      ${line && state !== 'locked' ? `<p class="sm-npc"><small>${NPC_LABEL}</small><q>${esc(line)}</q></p>` : ''}
      <div class="sm-st">${starsHtml(n)}</div>${cta}</aside>`;
  }

  draw();

  // Switching between a narrow and a wide window re-draws the other form.
  const onResize = () => { const w = isDesktop(mm); if (w !== wide) { wide = w; draw(); } };
  if (typeof addEventListener === 'function') addEventListener('resize', onResize);
  return () => { if (typeof removeEventListener === 'function') removeEventListener('resize', onResize); };
}
