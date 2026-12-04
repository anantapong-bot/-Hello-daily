import { todayLocal } from '../../core/dates.js';
import { computeStreak } from '../../core/streak.js';
import { levelProgress } from '../../core/points.js';
import { totalPoints } from '../../core/playerdata.js';
import { TIERS, tierInfo } from '../../core/tier.js';
import { esc } from '../components.js';

const NOTE = 'Tier เป็นค่าประมาณจากการเล่น ไม่ใช่ผลสอบรับรอง';

export function render(root, ctx) {
  const { data } = ctx;
  const pts = totalPoints(data);
  const lv = levelProgress(pts);
  const lvPct = lv.pct;
  const info = tierInfo(data);
  const streak = computeStreak(data.rounds.map((r) => r.date), todayLocal());
  const name = data.nickname || 'ผู้เล่น';
  const initial = esc([...name][0].toUpperCase());
  const goal = info.index < 1 ? 1 : info.index + 1; // first goal = Silver (A2); afterwards the next tier

  const hint = info.next
    ? `ตอบให้แม่นขึ้นและเรียนเพิ่มเรื่อย ๆ เพื่อไปให้ถึง ${esc(info.next.name)} (${esc(info.next.cefr)})`
    : 'ถึง Tier สูงสุดแล้ว';
  const rows = TIERS.map((t, i) => {
    const cls = i < info.index ? 'done' : i === info.index ? 'now' : i === goal ? 'goal' : '';
    const small = i === info.index ? `คุณอยู่ตรงนี้ ${esc(t.cefr)}`
      : i === goal && info.index < 1 ? `<span class="tg">เป้าหมายแรก</span> ${esc(t.cefr)}`
      : esc(t.cefr);
    return `<li class="${cls}"${i === info.index ? ' aria-current="step"' : ''}>${esc(t.name)}<small>${small}</small></li>`;
  }).join('');

  root.innerHTML = `<div class="screen profile">
    <div class="topbar"><button type="button" class="link back" data-home>กลับหน้าแรก</button></div>
    <div class="who">
      <span class="av lg" aria-hidden="true">${initial}</span>
      <div><div class="nm">${esc(name)}</div>
        <div class="sub">เลเวล ${lv.level} · ${pts} แต้ม</div></div>
      <button type="button" class="link" data-rename>เปลี่ยนชื่อ</button>
    </div>
    <div class="lvbar"><div class="xp"><i style="width:${lvPct}%"></i></div>
      <div class="lv">อีก ${Math.max(0, lv.next - pts)} แต้มถึงเลเวล ${lv.level + 1}${streak.count ? ` · ติดต่อกัน ${streak.count} วัน` : ''}</div></div>
    <div class="tier">
      <div class="lbl">Tier ของคุณตอนนี้</div>
      <div class="nm">${esc(info.tier.name)}<span class="cf">${esc(info.tier.cefr)}</span></div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(info.fraction * 100)}" aria-label="ความคืบหน้าไปยัง Tier ถัดไป"><i style="width:${Math.round(info.fraction * 100)}%"></i></div>
      <p>${hint}</p>
    </div>
    <ul class="ladder" style="--done:${info.index}">${rows}</ul>
    <div class="note">${NOTE}</div>
    <div class="grow"></div>
    <div class="bot"><button type="button" class="cta sign" data-retake>สอบวัดระดับอีกครั้ง</button></div>
  </div>`;

  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
  root.querySelector('[data-rename]').addEventListener('click', () => ctx.navigate('nickname', { edit: true }));
  root.querySelector('[data-retake]').addEventListener('click', () => ctx.navigate('placement', { retake: true }));
  root.querySelector('[data-home]').focus({ preventScroll: true });
  return undefined;
}
