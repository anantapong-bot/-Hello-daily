import { todayLocal, addDays, weekStart } from '../../core/dates.js';
import { computeStreak } from '../../core/streak.js';
import { levelProgress } from '../../core/points.js';
import { totalPoints } from '../../core/playerdata.js';
import { tierInfo } from '../../core/tier.js';
import { pickRound } from '../../core/picker.js';
import { availableModes, STORY_DONE_LABEL } from '../../core/modes.js';
import { ARCADE_LOCKED_TEXT, WORDS_LOCKED_TEXT, VOCAB_FAILED_TEXT, MAP_FAILED_TEXT } from '../play-shell.js';
import { isDesktop } from '../env.js';
import { LOAD_FAILED_TEXT as DIALOGUE_FAILED_TEXT } from '../../core/dialogue-view.js';
import { storyRoute, STATIONS } from '../../core/story.js';
import { esc, routeHtml, CHK_SVG } from '../components.js';

const DAY_LABELS = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
const ARCADE = { name: 'Arcade', sub: '60 วินาที ทำคอมโบ', color: 'var(--amber)', glyph: '⏱' };
const PAIRS = { name: 'เกมคำศัพท์', sub: 'จับคู่คำอังกฤษกับความหมาย', color: 'var(--blue)', glyph: '🃏' };
const FALLING = { name: 'คำร่วง', sub: 'พิมพ์คำอังกฤษก่อนคำร่วงถึงพื้น', color: 'var(--green)', glyph: '⌨' };
const SURVIVAL = { name: 'Survival', sub: 'หัวใจ 3 ดวง ไปได้ไกลแค่ไหน', color: 'var(--coral)', glyph: '♥' };
const DIALOGUE = { name: 'บทสนทนา', sub: 'คุยโต้ตอบสั้น ๆ', color: 'var(--green)', glyph: '💬' };
const STORY = { name: 'Story', sub: '', color: 'var(--violet)', glyph: '📖' };

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'สวัสดีตอนเช้า' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
}

function weekRow(played, rest, today) {
  const start = weekStart(today);
  let h = '<div class="week">';
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const cls = day === today && !played.has(day) ? 't' : played.has(day) ? 'd' : rest.has(day) ? 'r' : '';
    const inner = played.has(day) ? CHK_SVG : rest.has(day) ? 'พัก' : '';
    h += `<div class="${cls}">${DAY_LABELS[i]}<b>${inner}</b></div>`;
  }
  return h + '</div>';
}

function playRow(m, open, lockedText, attr) {
  const inner = `<span class="bd" style="background:${m.color}">${m.glyph}</span>
    <div><b>${m.name}</b><small>${esc(open ? m.sub : lockedText)}</small></div>`;
  return open
    ? `<button type="button" class="mrow go" data-${attr}>${inner}<span class="tag-go">เล่นเลย</span></button>`
    : `<div class="mrow soon" data-${attr}-locked>${inner}<span class="tag-soon">ล็อก</span></div>`;
}

export function render(root, ctx) {
  const { data } = ctx;
  const modes = Object.fromEntries(availableModes(data, !isDesktop(), ctx.items, ctx.vocab, ctx.dialogues, ctx.storyMap).map((m) => [m.id, m]));
  const wordsText = ctx.vocabFailed ? VOCAB_FAILED_TEXT : WORDS_LOCKED_TEXT;
  // app.js sets vocab = [] / dialogues = [] / storyMap = null on a failed load, so availableModes already locks these modes.
  const open = (id) => !modes[id].locked;
  const storyText = ctx.dialoguesFailed ? DIALOGUE_FAILED_TEXT : ctx.storyMapFailed ? MAP_FAILED_TEXT : 'แผนที่ภารกิจยังไม่พร้อม';
  const today = todayLocal();
  const dates = data.rounds.map((r) => r.date);
  const streak = computeStreak(dates, today);
  const done = dates.includes(today);
  const pts = totalPoints(data);
  const lv = levelProgress(pts);
  const pct = lv.pct;
  const tier = tierInfo(data).tier;
  const ids = pickRound({ cards: data.cards, items: ctx.items, today, recentAccuracy: null, rng: Math.random });
  const fresh = ids.filter((id) => !data.cards[id]).length;
  const name = data.nickname ? ` ${esc(data.nickname)}` : '';
  const initial = esc([...(data.nickname || 'H')][0].toUpperCase());

  const sub = done
    ? `ทำรอบวันนี้แล้ว${streak.count ? ` ติดต่อกันมา ${streak.count} วันแล้ว` : ''}`
    : `รอบวันนี้ยังไม่ได้เล่น${streak.count ? ` ติดต่อกันมา ${streak.count} วันแล้ว` : ''}`;
  const restLine = streak.restDays.length
    ? `<div class="note">ใช้วันพักไป ${streak.restDays.length} วัน (สัปดาห์ละ 1 วัน ไม่ทำให้ติดต่อกันขาด)</div>`
    : '';

  root.innerHTML = `<div class="screen wide home">
    <header class="hello"><i></i>Hello Daily<span class="me"><span class="tchip">${esc(tier.name)} ${esc(tier.cefr)}</span>
      <button type="button" class="av" data-profile aria-label="โปรไฟล์">${initial}</button></span></header>
    ${ctx.params && ctx.params.notice ? `<div class="notice ok" role="status" data-notice>${esc(ctx.params.notice)} <button type="button" class="link" data-dismiss aria-label="ปิด">ปิด</button></div>` : ''}
    <div class="home-grid">
      <section class="side">
        <h4>โหมดอื่น</h4>
        ${playRow(ARCADE, open('arcade'), ARCADE_LOCKED_TEXT, 'arcade')}
        ${playRow(PAIRS, open('pairs'), wordsText, 'pairs')}
        ${modes.falling.hidden ? '' : playRow(FALLING, open('falling'), wordsText, 'falling')}
        ${playRow(SURVIVAL, open('survival'), ARCADE_LOCKED_TEXT, 'survival')}
        ${playRow({ ...STORY, sub: modes.story.label === STORY_DONE_LABEL ? STORY_DONE_LABEL : modes.story.label ? `ด่านต่อไป: ${modes.story.label}` : `เดินทางผ่านบทสนทนา ${STATIONS} สถานี` }, open('story'), storyText, 'story')}
        ${playRow(DIALOGUE, open('dialogue'), DIALOGUE_FAILED_TEXT, 'dialogue')}
      </section>
      <section class="main">
        <h1>${greeting()}${name}</h1>
        <p class="sub">${esc(sub)}</p>
        <div class="panel">
          <h3>รอบวันนี้</h3>
          <p>ประโยคใหม่ ${fresh} ทบทวน ${ids.length - fresh} ใช้เวลาราว 6 นาที</p>
          <div class="routewrap">${routeHtml(10, done ? 10 : 0, true)}</div>
          ${done
            ? '<button type="button" class="cta" disabled>ทำรอบวันนี้แล้ว</button>'
            : '<button type="button" class="cta sign" data-start>เริ่มรอบวันนี้</button>'}
        </div>
      </section>
      <section class="aside">
        <div class="aside-me"><span class="av lg">${initial}</span><div><div class="nm">${esc(data.nickname || 'ผู้เล่น')}</div><span class="tchip">${esc(tier.name)} ${esc(tier.cefr)}</span></div></div>
        <div class="streak"><b>ติดต่อกัน ${streak.count} วัน</b><span>เลเวล ${lv.level}</span></div>
        ${weekRow(new Set(dates), new Set(streak.restDays), today)}
        ${restLine}
        <div class="lv"><span>${lv.points} จาก ${lv.next} แต้ม</span></div>
        <div class="xp"><i style="width:${pct}%"></i></div>
        <nav class="homelinks" aria-label="เมนูอื่น">
          <button type="button" class="link" data-profile>ดูโปรไฟล์</button>
          <button type="button" class="link" data-go="grammar">ไวยากรณ์</button>
          <button type="button" class="link" data-go="weekly">สรุปรายสัปดาห์</button>
          <button type="button" class="link" data-go="settings">ตั้งค่า</button>
        </nav>
      </section>
    </div>
  </div>`;

  root.querySelector('[data-arcade]')?.addEventListener('click', () => ctx.navigate('arcade'));
  root.querySelector('[data-pairs]')?.addEventListener('click', () => ctx.navigate('pairs'));
  root.querySelector('[data-falling]')?.addEventListener('click', () => ctx.navigate('falling'));
  root.querySelector('[data-survival]')?.addEventListener('click', () => ctx.navigate('survival'));
  root.querySelector('[data-story]')?.addEventListener('click', () => ctx.navigate(storyRoute(ctx.data, ctx.storyMap, ctx.dialogues) === 'story-complete' ? 'story-complete' : 'story-map'));
  root.querySelector('[data-dialogue]')?.addEventListener('click', () => ctx.navigate('dialogue-list'));
  root.querySelector('[data-start]')?.addEventListener('click', () => ctx.navigate('round'));
  for (const b of root.querySelectorAll('[data-profile]')) b.addEventListener('click', () => ctx.navigate('profile'));
  root.querySelector('[data-dismiss]')?.addEventListener('click', () => root.querySelector('[data-notice]').remove());
  for (const b of root.querySelectorAll('[data-go]')) b.addEventListener('click', () => ctx.navigate(b.dataset.go));
  return undefined;
}
