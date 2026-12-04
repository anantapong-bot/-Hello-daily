import { msg, resultFooterHtml } from '../play-shell.js';
import { esc } from '../components.js';
import { stationOf, storyRoute } from '../../core/story.js';

const num = (x) => Number.isFinite(x);

// Read-only: the mission screen already saved the result. A reload lands here with no params and writes nothing.
export function render(root, ctx) {
  const p = ctx.params || {};
  const st = stationOf(ctx.storyMap, p.id);
  if (!st || !num(p.score) || !num(p.correct) || !num(p.total)) return msg(root, ctx, 'ยังไม่มีผลของภารกิจนี้');
  const n = Math.max(0, Math.min(3, Math.trunc(num(p.newStars) ? p.newStars : 0)));
  const starsHtml = `<div class="stars" role="img" aria-label="${n} ดาวจาก 3">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</div>`;
  const next = typeof p.unlockedStationId === 'string' ? stationOf(ctx.storyMap, p.unlockedStationId) : null;
  const bonus = num(p.bonus) && p.bonus > 0 ? `<p>โบนัสภารกิจ +${p.bonus}</p>` : '';
  // A play that finished a line: the unlocked station opens another line, or the last station finished all 20 (paid the line bonus).
  const lineDone = next ? next.line !== st.line
    : num(p.bonus) && p.bonus >= 100 && storyRoute(ctx.data, ctx.storyMap, ctx.dialogues || []) === 'story-complete';
  const lineBtn = lineDone ? `<button type="button" class="cta sign" data-line>${next ? 'ดูสรุปสายนี้' : 'ดูสรุปการเดินทาง'}</button>` : '';
  const unlock = next ? `<p class="dunlock">เปิดด่านใหม่แล้ว: ${esc(next.label)} <small>${esc(next.sub)}</small></p>` : '';
  root.innerHTML = `<div class="stage res-stage"><div class="res">
    <div class="res-score">
      <p>${esc(st.label)} · ${esc(st.sub)}</p>
      ${starsHtml}
      <div class="big2">${Math.round(p.score * 100)}%</div>
      <p>ตอบถูกตั้งแต่ครั้งแรก ${p.correct} จาก ${p.total} ประโยค</p>
      ${bonus}${unlock}${lineBtn}
    </div>
    <div class="res-rows">
      ${resultFooterHtml(num(p.awarded) ? p.awarded : 0, num(p.raw) ? p.raw : 0, { again: 'เล่นด่านนี้อีกครั้ง', home: 'กลับแผนที่' })}
    </div></div></div>`;
  root.querySelector('[data-again]').addEventListener('click', () => ctx.navigate('mission', { id: st.id }));
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('story-map', { id: next ? next.id : st.id, fresh: next ? next.id : undefined }));
  const lb = root.querySelector('[data-line]');
  if (lineDone) lb.addEventListener('click', () => ctx.navigate(...(next ? ['line-complete', { id: st.line }] : ['story-complete'])));
  (lineDone ? lb : root.querySelector('[data-again]')).focus({ preventScroll: true });
  return undefined;
}
