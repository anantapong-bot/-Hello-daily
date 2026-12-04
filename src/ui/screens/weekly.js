import { todayLocal } from '../../core/dates.js';
import { weeklySummary } from '../../core/points.js';
import { esc } from '../components.js';

export function render(root, ctx) {
  const s = weeklySummary(ctx.data, ctx.items, todayLocal());
  const thByEn = new Map(ctx.items.map((it) => [it.en, it.th]));
  const body = s.rounds === 0
    ? '<p class="note">สัปดาห์นี้ยังไม่มีรอบที่เล่น เริ่มรอบวันนี้แล้วสรุปจะขึ้นที่นี่</p>'
    : `<div class="panel sum"><h3>สัปดาห์นี้</h3>
        <p>เล่นแล้ว ${s.rounds} รอบ ตอบถูกในครั้งแรก ${Math.round(s.accuracy * 100)}%</p></div>
      <h4 class="rev-h">ประโยคที่เรียนแล้ว (${s.sentences.length})</h4>
      ${s.sentences.map((en, i) => `<div class="rev"><div><div class="rv-en">${esc(en)}</div>
        <button type="button" class="strip-th" data-th="${i}" aria-expanded="false">แตะเพื่อดูคำแปล</button></div></div>`).join('')}`;

  root.innerHTML = `<div class="screen weekly">
    <div class="topbar"><button type="button" class="link back" data-home>กลับหน้าแรก</button></div>
    <h1 class="gh" tabindex="-1">สรุปรายสัปดาห์</h1>
    ${body}
  </div>`;

  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
  for (const b of root.querySelectorAll('[data-th]')) {
    b.addEventListener('click', () => {
      const open = b.getAttribute('aria-expanded') === 'true';
      b.setAttribute('aria-expanded', String(!open));
      b.textContent = open ? 'แตะเพื่อดูคำแปล' : (thByEn.get(s.sentences[Number(b.dataset.th)]) || '');
    });
  }
  root.querySelector('.gh').focus({ preventScroll: true });
  return undefined;
}
