// Story map drawing. mapLayout is pure geometry; mapSvg turns a layout + station states into an SVG string.
// Geometry follows docs/mockup/index.html (#dmap horizontal network, #mmap vertical line). Every text goes through esc().
import { esc } from './components.js';

const LABEL_MAX = 14; // Thai characters per <tspan>
const SUB_MAX = 20; // English subtitle characters per <tspan> (vertical only)
const H_X = [70, 170, 330, 540, 650];
const H_LOW = 2; // the third station sits on the lower step of the line
const V_PTS = [[60, 40], [60, 100], [112, 200], [112, 258], [60, 362]];
const FONT_H = 'Kanit,Noto Sans Thai,sans-serif';
const FONT_B = 'Noto Sans Thai,sans-serif';
const STATE_TEXT = { done: 'ผ่านแล้ว', now: 'ด่านปัจจุบัน', locked: 'ยังล็อก' };

const cpLen = (s) => [...s].length;
const segmenter = (g) => (typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: g }) : null);

function chop(piece, max) { // hard split by grapheme so a tone mark never starts a line
  const seg = segmenter('grapheme');
  const gs = seg ? [...seg.segment(piece)].map((x) => x.segment) : [...piece];
  const out = [];
  let cur = '';
  for (const g of gs) {
    if (cur && cpLen(cur) + cpLen(g) > max) { out.push(cur); cur = ''; }
    cur += g;
  }
  if (cur) out.push(cur);
  return out;
}

// Thai has no spaces: pack dictionary words greedily, hard-chopping only a word longer than max.
function greedy(text, max) {
  const s = String(text ?? '').trim();
  if (!s) return [];
  const seg = segmenter('word');
  const words = seg ? [...seg.segment(s)].map((x) => x.segment) : [s];
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cpLen(w) > max) {
      if (cur) { lines.push(cur); cur = ''; }
      const parts = chop(w, max);
      cur = parts.pop();
      lines.push(...parts);
    } else if (cpLen(cur) + cpLen(w) > max) { lines.push(cur); cur = w; } else cur += w;
  }
  if (cur) lines.push(cur);
  return lines.map((l, i) => (i === 0 ? l : l.replace(/^\s+/, ''))).filter(Boolean);
}

// Same number of lines as the greedy wrap, but as even as possible (no lonely last syllable).
export function wrapLabel(text, max = LABEL_MAX) {
  const base = greedy(text, max);
  if (base.length < 2) return base;
  for (let m = Math.ceil(cpLen(base.join('')) / base.length); m < max; m++) {
    const t = greedy(text, m);
    if (t.length === base.length && t.every((l) => cpLen(l) <= m)) return t;
  }
  return base;
}

function wrapWords(text, max) {
  const out = [];
  let cur = '';
  for (const w of String(text ?? '').split(/\s+/).filter(Boolean)) {
    if (cur && cpLen(cur) + 1 + cpLen(w) > max) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
}

const linesOf = (map) => (map && Array.isArray(map.lines) ? map.lines : []);

// Returns { lines: [{ id, path, upTo: string[], stations: [{ id, x, y, labelSide }] }], width, height }.
// upTo[i] is the path from the start of the line to station i (used to draw the part already travelled).
export function mapLayout(map, orientation) {
  if (orientation === 'vertical') {
    const path = 'M60,40 V110 L112,162 V268 L60,320 V362';
    const upTo = ['M60,40', 'M60,40 V100', 'M60,40 V110 L112,162 V200', 'M60,40 V110 L112,162 V258', path];
    return {
      width: 280, height: 410,
      lines: linesOf(map).map((l) => ({
        id: l.id, path, upTo,
        stations: (l.stations || []).map((s, i) => ({ id: s.id, x: V_PTS[i][0], y: V_PTS[i][1], labelSide: 'right' })),
      })),
    };
  }
  return {
    width: 760, height: 560,
    lines: linesOf(map).map((l, li) => {
      const y = 104 + 116 * li;
      const low = y + 40;
      const head = `M40,${y} H200 L250,${low} H420 L470,${y} H680`;
      return {
        id: l.id, path: head,
        upTo: [`M40,${y} H70`, `M40,${y} H170`, `M40,${y} H200 L250,${low} H330`, `M40,${y} H200 L250,${low} H420 L470,${y} H540`, `M40,${y} H200 L250,${low} H420 L470,${y} H650`],
        stations: (l.stations || []).map((s, i) => ({ id: s.id, x: H_X[i], y: i === H_LOW ? low : y, labelSide: i === H_LOW ? 'below' : 'above' })),
      };
    }),
  };
}

function tspans(parts, x, dy, first) {
  return parts.map((p, i) => `<tspan x="${x}" ${i === 0 ? `dy="${first}"` : `dy="${dy}"`}>${esc(p)}</tspan>`).join('');
}

function markerSvg(st, state, color, ring) {
  const { x, y } = st;
  if (state === 'done') return `<circle class="mp-dot" cx="${x}" cy="${y}" r="${ring === 'v' ? 13 : 12}" fill="${esc(color)}" stroke="#fff" stroke-width="4"/><circle cx="${x}" cy="${y}" r="4" fill="#fff"/>`;
  if (state === 'now') return `<circle class="mp-dot" cx="${x}" cy="${y}" r="17" fill="#FFC72C" stroke="#14233C" stroke-width="5"/>`;
  return `<circle class="mp-dot" cx="${x}" cy="${y}" r="${ring === 'v' ? 11 : 9}" fill="#F3F5F7" stroke="#B3BECB" stroke-width="4"/>`;
}

// opts: { only: lineId (draw one line), fresh: stationId (fill-in motion), selected: stationId (dashed ring) }
export function mapSvg(layout, states, map, opts = {}) {
  const vertical = layout.lines.some((l) => l.stations.some((s) => s.labelSide === 'right'));
  const byId = new Map(linesOf(map).map((l) => [l.id, l]));
  const st = states || {};
  let h = '';
  for (const L of layout.lines) {
    if (opts.only !== undefined && opts.only !== L.id) continue;
    const def = byId.get(L.id) || {};
    const stations = Array.isArray(def.stations) ? def.stations : [];
    const color = def.color || '#657287';
    const state = (i) => st[L.stations[i].id] || 'locked';
    const reached = L.stations.reduce((m, _s, i) => (state(i) !== 'locked' ? i : m), -1);
    const base = 0.28; // the whole line is faint; the travelled part is drawn solid on top
    const w = vertical ? 10 : 12;
    h += `<g class="mp-line" data-line="${esc(L.id)}">`;
    h += `<path d="${L.path}" fill="none" stroke="${esc(color)}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" opacity="${base}"/>`;
    if (reached >= 0) h += `<path d="${L.upTo[reached]}" fill="none" stroke="${esc(color)}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (!vertical) {
      const y0 = L.stations[0].y;
      // short tag: the number and the topic (the long form lives in the detail panel); it must stay left of the bend
      const name = `${L.id}  ${String(def.name || '').replace(/^สายที่\s*\d+\s*/, '')}`;
      const tagW = Math.min(190, Math.round(cpLen(name) * 5.4 + 24));
      h += `<rect x="40" y="${y0 - 92}" rx="12" height="24" width="${tagW}" fill="${reached >= 0 ? esc(color) : '#7A889B'}"/>`;
      h += `<text x="53" y="${y0 - 75}" font-family="${FONT_H}" font-size="12.5" font-weight="500" fill="#fff">${esc(name)}</text>`;
    }
    L.stations.forEach((p, i) => {
      const s = stations[i] || { id: p.id, label: '', sub: '' };
      const sState = state(i);
      const label = wrapLabel(s.label);
      const col = sState === 'locked' ? '#5E6B80' : '#14233C';
      const weight = sState === 'now' ? 700 : 500;
      const fresh = opts.fresh === p.id ? ' mp-fresh' : '';
      h += `<g class="mp-st${fresh}" role="button" tabindex="0" data-station="${esc(p.id)}" data-state="${sState}" aria-label="${esc(`${s.label} ${STATE_TEXT[sState]}`)}">`;
      h += `<circle class="mp-hit" cx="${p.x}" cy="${p.y}" r="24" fill="transparent"/>`;
      if (opts.selected === p.id) h += `<circle class="mp-sel" cx="${p.x}" cy="${p.y}" r="24" fill="none" stroke="#14233C" stroke-width="2.5" stroke-dasharray="4 4"/>`;
      h += `<g class="mp-mark">${markerSvg(p, sState, color, vertical ? 'v' : 'h')}</g>`;
      if (vertical) {
        const sub = wrapWords(s.sub, SUB_MAX);
        const top = p.y - 2 - (label.length - 1) * 9;
        h += `<text class="mp-lab" x="${p.x + 34}" y="0" font-family="${FONT_H}" font-size="17" font-weight="${weight}" fill="${col}">${tspans(label, p.x + 34, 19, top)}</text>`;
        h += `<text class="mp-sub" x="${p.x + 34}" y="0" font-family="${FONT_B}" font-size="12.5" fill="#5E6B80">${tspans(sub, p.x + 34, 15, top + (label.length - 1) * 19 + 17)}</text>`;
      } else if (p.labelSide === 'below') {
        h += `<text class="mp-lab" x="${p.x}" y="0" text-anchor="middle" font-family="${FONT_H}" font-size="14" font-weight="${weight}" fill="${col}">${tspans(label, p.x, 16, p.y + 36)}</text>`;
      } else {
        h += `<text class="mp-lab" x="${p.x}" y="0" text-anchor="middle" font-family="${FONT_H}" font-size="14" font-weight="${weight}" fill="${col}">${tspans(label, p.x, 16, p.y - 32 - (label.length - 1) * 16)}</text>`;
      }
      h += '</g>';
    });
    h += '</g>';
  }
  return `<svg class="mp-svg" viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" role="group" aria-label="แผนที่ภารกิจ" xmlns="http://www.w3.org/2000/svg">${h}</svg>`;
}
