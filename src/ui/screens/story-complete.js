import { STATIONS, STATIONS_PER_LINE, lineStars, storyRoute } from '../../core/story.js';
import { tierInfo } from '../../core/tier.js';
import { LOAD_FAILED_TEXT } from '../../core/dialogue-view.js';
import { esc } from '../components.js';
import { msg, MAP_FAILED_TEXT } from '../play-shell.js';

// Shown when all 20 stations are passed (storyRoute). Recomputed from data; otherwise it says the trip is not finished.
export function render(root, ctx) {
  const all = ctx.dialogues || [];
  if (ctx.dialoguesFailed || !all.length) return msg(root, ctx, LOAD_FAILED_TEXT);
  const map = ctx.storyMap;
  if (ctx.storyMapFailed || !map || !Array.isArray(map.lines) || !map.lines.length) return msg(root, ctx, MAP_FAILED_TEXT);
  if (storyRoute(ctx.data, map, all) !== 'story-complete') {
    root.innerHTML = `<div class="msg"><p>ยังเดินทางไม่ครบทุกสาย</p><button type="button" class="cta sign" data-map>ไปที่แผนที่</button></div>`;
    root.querySelector('[data-map]').addEventListener('click', () => ctx.navigate('story-map'));
    return undefined;
  }
  const rows = map.lines.map((l) => {
    const n = lineStars(ctx.data, l);
    return `<li style="--lc:${esc(l.color)}"><span>${esc(l.name)}</span><b>★ ${n}/${STATIONS_PER_LINE * 3}</b></li>`;
  }).join('');
  const total = map.lines.reduce((s, l) => s + lineStars(ctx.data, l), 0);
  const tier = tierInfo(ctx.data).tier;
  root.innerHTML = `<div class="screen lc">
    <div class="lc-card">
      <small>เดินทางครบทุกสายแล้ว</small>
      <h2>จบเรื่องราวทั้ง ${STATIONS} สถานี</h2>
      <div class="lc-stars" role="img" aria-label="${total} ดาวจาก ${STATIONS * 3}">★ ${total} จาก ${STATIONS * 3} ดาว</div>
      <ul class="lc-lines">${rows}</ul>
      <p class="lc-tier"><small>ระดับตอนนี้</small><b>${esc(tier.name)} ${esc(tier.cefr)}</b></p>
    </div>
    <button type="button" class="cta sign" data-practice>ซ้อมบทสนทนา</button>
    <button type="button" class="cta quit" data-map>ดูแผนที่อีกครั้ง</button>
  </div>`;
  root.querySelector('[data-practice]').addEventListener('click', () => ctx.navigate('dialogue-list'));
  root.querySelector('[data-map]').addEventListener('click', () => ctx.navigate('story-map'));
  root.querySelector('[data-practice]').focus({ preventScroll: true });
  return undefined;
}
