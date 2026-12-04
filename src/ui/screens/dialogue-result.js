import { msg, resultFooterHtml } from '../play-shell.js';
import { esc } from '../components.js';

const num = (x) => Number.isFinite(x);

// Read-only: the dialogue screen already saved the result. A reload lands here with no params and writes nothing.
export function render(root, ctx) {
  const p = ctx.params || {};
  if (typeof p.id !== 'string' || !num(p.score) || !num(p.correct) || !num(p.total)) return msg(root, ctx, 'ยังไม่มีผลของบทสนทนานี้');
  const dlg = (ctx.dialogues || []).find((d) => d.id === p.id);
  const pct = Math.round(p.score * 100);
  const raw = num(p.raw) ? p.raw : 0;
  const note = p.newBest ? '<div class="newrec">คะแนนสูงสุดใหม่</div>' : '';
  const unlock = p.unlockedArrange ? '<p class="dunlock">บทนี้ปลดล็อกโหมดเรียงคำแล้ว ครั้งต่อไปจะได้ฝึกเรียงคำเอง</p>' : '';
  root.innerHTML = `<div class="stage res-stage"><div class="res">
    <div class="res-score">
      <p>${dlg ? esc(dlg.title.en) : 'บทสนทนา'}</p>
      ${note}
      <div class="big2">${pct}%</div>
      <p>ตอบถูกตั้งแต่ครั้งแรก ${p.correct} จาก ${p.total} ประโยค</p>
      ${p.prevBest > 0 ? `<p>คะแนนสูงสุดเดิม ${Math.round(p.prevBest * 100)}%</p>` : ''}
      ${unlock}
    </div>
    <div class="res-rows">
      ${resultFooterHtml(num(p.awarded) ? p.awarded : 0, raw, { again: 'ลองใหม่', home: 'กลับ' })}
    </div></div></div>`;
  root.querySelector('[data-again]').addEventListener('click', () => ctx.navigate('dialogue', { id: p.id }));
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('dialogue-list'));
  root.querySelector('[data-again]').focus({ preventScroll: true });
  return undefined;
}
