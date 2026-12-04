import { msg, resultFooterHtml } from '../play-shell.js';
import { heartsHtml, railHtml } from '../survival-view.js';

const num = (x) => Number.isFinite(x);

// Read-only: the run was already saved by the survival screen. A reload lands here with no params and writes nothing.
export function render(root, ctx) {
  const p = ctx.params || {};
  if (!num(p.stage) || !num(p.correct)) return msg(root, ctx, 'ยังไม่มีผลของเกมนี้');
  const raw = num(p.raw) ? p.raw : 0;
  const hearts = num(p.hearts) ? p.hearts : 0;
  root.innerHTML = `<div class="stage res-stage"><div class="res">
    <div class="res-score">
      ${heartsHtml(hearts, 'big')}
      <p>${hearts === 0 ? 'หัวใจหมดแล้ว ไปได้ถึง' : 'จบรอบนี้ ไปได้ถึง'}</p>
      ${p.newRecord ? '<div class="newrec">สถิติใหม่</div>' : ''}
      <div class="big2">ด่าน ${p.stage}</div>
      ${p.prevBest > 0 ? `<p>สถิติเดิม ด่าน ${p.prevBest}</p>` : ''}
    </div>
    <div class="res-rows">
      ${railHtml(p.stage, 0)}
      <div class="rrow"><span>ตอบถูก</span><b>${p.correct} ข้อ</b></div>
      <div class="rrow"><span>ถูกติดกันสูงสุด</span><b>${num(p.bestStreak) ? p.bestStreak : 0}</b></div>
      ${num(p.runs) && p.runs > 0 ? `<div class="rrow"><span>รอบทั้งหมดที่เคยเล่น</span><b>${p.runs}</b></div>` : ''}
      ${resultFooterHtml(num(p.awarded) ? p.awarded : 0, raw)}
    </div></div></div>`;
  root.querySelector('[data-again]').addEventListener('click', () => ctx.navigate('survival'));
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
  root.querySelector('[data-again]').focus({ preventScroll: true });
  return undefined;
}
