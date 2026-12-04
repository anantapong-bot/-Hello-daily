import { STATIONS_PER_LINE, lineStars, stationStates } from '../../core/story.js';
import { LOAD_FAILED_TEXT } from '../../core/dialogue-view.js';
import { esc } from '../components.js';
import { msg, MAP_FAILED_TEXT } from '../play-shell.js';

// Params: { id: line id }. Read-only and recomputed from data: a line that is not fully passed shows a notice, never a trophy.
export function render(root, ctx) {
  const all = ctx.dialogues || [];
  if (ctx.dialoguesFailed || !all.length) return msg(root, ctx, LOAD_FAILED_TEXT);
  const map = ctx.storyMap;
  if (ctx.storyMapFailed || !map || !Array.isArray(map.lines) || !map.lines.length) return msg(root, ctx, MAP_FAILED_TEXT);
  const idx = map.lines.findIndex((l) => l.id === (ctx.params && ctx.params.id));
  if (idx < 0) return msg(root, ctx, 'ไม่พบสายนี้');
  const line = map.lines[idx];
  const states = stationStates(ctx.data, map, all);
  if (!line.stations.every((s) => states[s.id] === 'done')) return msg(root, ctx, 'สายนี้ยังไม่ผ่านครบทุกสถานี');
  const total = lineStars(ctx.data, line);
  const next = map.lines[idx + 1] || null;
  const first = next ? next.stations[0] : null;
  root.innerHTML = `<div class="screen lc">
    <div class="lc-card" style="--lc:${esc(line.color)}">
      <small>ผ่านครบทุกสถานีแล้ว</small>
      <h2>${esc(line.name)}</h2>
      <div class="lc-stars" role="img" aria-label="${total} ดาวจาก ${STATIONS_PER_LINE * 3}">★ ${total} จาก ${STATIONS_PER_LINE * 3} ดาว</div>
      ${next ? `<p class="lc-next"><small>สายต่อไป</small><b style="color:${esc(next.color)}">${esc(next.name)}</b><span>เริ่มที่ ${esc(first.label)} <small>${esc(first.sub)}</small></span></p>` : ''}
    </div>
    ${next ? '<button type="button" class="cta sign" data-next>ไปสายต่อไป</button>' : ''}
    <button type="button" class="cta${next ? ' quit' : ' sign'}" data-home>กลับแผนที่</button>
  </div>`;
  const last = line.stations[line.stations.length - 1];
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('story-map', { id: last.id }));
  const nx = root.querySelector('[data-next]');
  if (next) nx.addEventListener('click', () => ctx.navigate('story-map', { id: first.id, fresh: first.id }));
  (next ? nx : root.querySelector('[data-home]')).focus({ preventScroll: true });
  return undefined;
}
