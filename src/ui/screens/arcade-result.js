import { msg, resultFooterHtml } from '../play-shell.js';
import { multiplierFor } from '../../core/arcade.js';

const fmt = (n) => Number(n).toLocaleString('en-US');

// Read-only: the run was already saved by the arcade screen. A reload lands here with no params and writes nothing.
export function render(root, ctx) {
  const p = ctx.params || {};
  if (!Number.isFinite(p.score) || !Number.isFinite(p.total)) {
    return msg(root, ctx, 'ยังไม่มีผลของเกมนี้');
  }
  const raw = Number.isFinite(p.raw) ? p.raw : 0;
  root.innerHTML = `<div class="stage res-stage"><div class="res">
    <div class="res-score">
      ${p.newRecord ? '<div class="newrec">สถิติใหม่</div>' : ''}
      <div class="big2">${fmt(p.score)}</div>
      <p>คะแนนรอบนี้${p.prevBest > 0 ? ` · สถิติเดิม ${fmt(p.prevBest)}` : ''}</p>
    </div>
    <div class="res-rows">
      <div class="rrow"><span>ตอบถูก</span><b>${p.correct} จาก ${p.total}</b></div>
      <div class="rrow"><span>คอมโบสูงสุด</span><b>x${multiplierFor(p.bestCombo || 0)}</b></div>
      <div class="rrow"><span>ถูกต่อเนื่องสูงสุด</span><b>${p.bestCombo || 0} ข้อ</b></div>
      ${resultFooterHtml(p.awarded, raw)}
    </div></div></div>`;
  root.querySelector('[data-again]').addEventListener('click', () => ctx.navigate('arcade'));
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
  root.querySelector('[data-again]').focus({ preventScroll: true });
  return undefined;
}
