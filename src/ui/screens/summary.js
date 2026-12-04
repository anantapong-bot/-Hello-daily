import { todayLocal } from '../../core/dates.js';
import { computeStreak } from '../../core/streak.js';
import { levelProgress } from '../../core/points.js';
import { totalPoints } from '../../core/playerdata.js';
import { esc, SPK_SVG } from '../components.js';
import { msg } from '../play-shell.js';

function headline(rate) {
  if (rate >= 0.9) return 'เก่งมาก';
  if (rate >= 0.6) return 'ดีมาก';
  return 'สู้ต่อนะ พรุ่งนี้ลองใหม่';
}

export function render(root, ctx) {
  const p = ctx.params || {};
  const outs = Array.isArray(p.outcomes) ? p.outcomes : null;
  if (!outs || !outs.length) {
    return msg(root, ctx, 'ยังไม่มีผลของรอบนี้');
  }
  const { data } = ctx;
  const byId = new Map(ctx.items.map((it) => [it.id, it]));
  const first = outs.filter((o) => o.firstTryCorrect).length;
  const rate = first / outs.length;
  const pts = totalPoints(data);
  const lv = levelProgress(pts);
  const pct = lv.pct;
  const streak = computeStreak(data.rounds.map((r) => r.date), p.today || todayLocal());
  const review = outs.filter((o) => (o.revealedThai || !o.firstTryCorrect) && byId.has(o.itemId));

  root.innerHTML = `<div class="screen summary">
    <div class="mid">
      <div class="panel sum">
        <h3>${headline(rate)}</h3>
        <p>ตอบถูกในครั้งแรก ${first} จาก ${outs.length} ประโยค</p>
        <div class="big-pts">+${Number(p.points) || 0}<small>แต้มรอบนี้</small></div>
      </div>
      <div class="streak"><b>ติดต่อกัน ${streak.count} วัน</b><span>เลเวล ${lv.level}</span></div>
      <div class="lv"><span>รวม ${lv.points} จาก ${lv.next} แต้ม</span></div>
      <div class="xp"><i style="width:${pct}%"></i></div>
      ${review.length ? `<h4 class="rev-h">ประโยคที่ควรทบทวน</h4>
        ${review.map((o) => {
          const it = byId.get(o.itemId);
          return `<div class="rev"><button type="button" class="sp" data-say="${esc(o.itemId)}" aria-label="ฟังประโยค">${SPK_SVG}</button>
            <div><div class="rv-en">${esc(it.en)}</div><div class="rv-th">${esc(it.th)}</div></div></div>`;
        }).join('')}` : '<p class="note">ไม่มีประโยคที่ต้องทบทวนเพิ่ม</p>'}
    </div>
    <div class="bot"><button type="button" class="cta" data-home>กลับหน้าแรก</button></div>
  </div>`;

  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
  for (const b of root.querySelectorAll('[data-say]')) {
    b.addEventListener('click', () => ctx.speak(byId.get(b.dataset.say).en));
  }
  return undefined;
}
