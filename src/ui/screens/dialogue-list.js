import { dialogueLocks, dialogueMode } from '../../core/dialogue.js';
import { GROUPS, LOCK_REASON, LOAD_FAILED_TEXT, groupDialogues, listSummary, playedCount, entryOf, bestPercent, scoreTone } from '../../core/dialogue-view.js';
import { esc } from '../components.js';
import { msg } from '../play-shell.js';

const MODE_LABEL = { choose: 'เลือกคำตอบ', arrange: 'เรียงคำ' };

function rowHtml(data, dlg, n, locked) {
  const gc = GROUPS[dlg.group] || GROUPS[1];
  const e = entryOf(data, dlg.id);
  const head = `<span class="lk" style="background:${locked ? 'var(--paper)' : 'var(--green-soft)'}">${locked ? '🔒' : n}</span>`;
  if (locked) {
    return `<div class="dl2 lock" data-locked="${esc(dlg.id)}">${head}<div class="t"><b>${esc(dlg.title.en)}</b><small>${esc(LOCK_REASON)}</small></div></div>`;
  }
  const pct = bestPercent(e);
  const mode = dialogueMode(data, dlg.id);
  const sub = pct === null ? 'ยังไม่เคยเล่น' : `เล่น ${e.plays} ครั้ง`;
  return `<button type="button" class="dl2 go" data-open="${esc(dlg.id)}" style="--gc:${gc.color}">${head}
    <div class="t"><b>${esc(dlg.title.en)}</b><small>${esc(dlg.title.th)} · ${esc(sub)}</small></div>
    <span class="mdl${mode === 'choose' ? ' soft' : ''}">${MODE_LABEL[mode]}</span>
    <span class="sc2 ${scoreTone(e)}">${pct === null ? 'ใหม่' : `${pct}%`}</span></button>`;
}

// Practice list: all dialogues grouped by scenario. Read-only; tapping an open row starts that dialogue.
export function render(root, ctx) {
  const all = ctx.dialogues || [];
  if (ctx.dialoguesFailed || !all.length) return msg(root, ctx, LOAD_FAILED_TEXT);
  const { data } = ctx;
  const locks = dialogueLocks(data, all);
  const sum = listSummary(data, all);
  const groups = groupDialogues(all).map(({ group, items }) => {
    const gc = GROUPS[group] || GROUPS[1];
    return `<section class="dgrp" aria-label="${esc(gc.name)}"><div class="dgh"><span class="dot" style="border-color:${gc.color}"></span>${esc(gc.name)}<small>เล่นแล้ว ${playedCount(data, items)}/${items.length}</small></div>
      ${items.map(({ dlg, n }) => rowHtml(data, dlg, n, Boolean(locks[dlg.id]))).join('')}</section>`;
  }).join('');
  root.innerHTML = `<div class="screen wide dlist">
    <header class="tb3"><button type="button" class="exit" data-back>กลับ</button>
      <div><h3>บทสนทนา</h3><small>เล่นแล้ว ${sum.played} จาก ${sum.total} บท${sum.avg === null ? '' : ` · คะแนนดีที่สุดเฉลี่ย ${sum.avg}%`}</small></div></header>
    <p class="note dnote">ได้ 80% ขึ้นไป ครั้งต่อไปจะฝึกแบบเรียงคำ · บทถัดไปเปิดเมื่อบทก่อนหน้าได้ 50%</p>
    <div class="dgrid">${groups}</div></div>`;
  root.querySelector('[data-back]').addEventListener('click', () => ctx.navigate('home'));
  for (const b of root.querySelectorAll('[data-open]')) b.addEventListener('click', () => ctx.navigate('dialogue', { id: b.dataset.open }));
  return undefined;
}
