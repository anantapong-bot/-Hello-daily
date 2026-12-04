import { todayLocal } from '../../core/dates.js';
import { dialogueMode, startDialogue, score, finishMission } from '../../core/dialogue.js';
import { LOAD_FAILED_TEXT } from '../../core/dialogue-view.js';
import { stationStates, stationOf } from '../../core/story.js';
import { playSfx, sfxEnabled } from '../../audio/sfx.js';
import { esc } from '../components.js';
import { msg, guardedCommit, MAP_FAILED_TEXT } from '../play-shell.js';
import { mountDialogue } from '../dialogue-chat.js';
import { mediaQuery } from '../env.js';

// Params: { id: stationId }. Scene text -> chat (shared mountDialogue) -> mission-result.
export function render(root, ctx) {
  const all = ctx.dialogues || [];
  if (ctx.dialoguesFailed || !all.length) return msg(root, ctx, LOAD_FAILED_TEXT);
  if (ctx.storyMapFailed || !ctx.storyMap) return msg(root, ctx, MAP_FAILED_TEXT);
  const st = stationOf(ctx.storyMap, ctx.params && ctx.params.id);
  if (!st) return msg(root, ctx, 'ไม่พบด่านนี้');
  const dlg = all.find((d) => d.id === st.dialogueId);
  if (!dlg) return msg(root, ctx, 'ไม่พบบทสนทนาของด่านนี้');
  const state = stationStates(ctx.data, ctx.storyMap, all)[st.id];
  if (state !== 'done' && state !== 'now') return msg(root, ctx, 'ด่านนี้ยังไม่เปิด ผ่านด่านก่อนหน้าก่อน');
  const mode = dialogueMode(ctx.data, dlg.id); // follows the v3 rule: arrange once best >= 0.8
  if (!startDialogue(dlg, mode, Math.random)) return msg(root, ctx, 'บทสนทนานี้ข้อมูลไม่ครบ เล่นไม่ได้');

  const mm = mediaQuery();
  const startId = ctx.data.id; // another player loaded mid-mission must not receive this result
  const today = todayLocal();
  let stopChat = null;

  function commit(s) {
    return guardedCommit(root, ctx, startId, () => {
      const r = finishMission(ctx.data, ctx.storyMap, dlg, s, today, Date.now(), ctx.dialogues);
      if (r.data !== ctx.data) ctx.update(r.data);
      return r;
    });
  }

  function onFinish(s) {
    const sc = score(s);
    const r = commit(s);
    if (r === null) return;
    playSfx('end', sfxEnabled(ctx.data, mm));
    ctx.navigate('mission-result', {
      id: st.id, score: sc.score, correct: sc.correct, total: sc.total,
      awarded: r.awarded, bonus: r.bonus, raw: r.raw, newStars: r.newStars, unlockedStationId: r.unlockedStationId,
    });
  }

  function onQuit(s) {
    if (s.results.length > 0 && commit(s) === null) return;
    ctx.navigate('story-map');
  }

  root.innerHTML = `<div class="stage"><div class="msg">
    <small style="color:${esc(st.color)}">${esc(st.lineName)}</small>
    <h3>${esc(st.label)}</h3><small>${esc(st.sub)}</small>
    <p>${esc(dlg.setting)}</p>
    <button type="button" class="cta sign" data-start>เริ่มภารกิจ</button>
    <button type="button" class="cta quit" data-home>กลับแผนที่</button></div></div>`;
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('story-map', { id: st.id }));
  root.querySelector('[data-start]').addEventListener('click', () => {
    stopChat = mountDialogue(root, ctx, dlg, { mode, onFinish, onQuit });
    if (stopChat === null) msg(root, ctx, 'บทสนทนานี้ข้อมูลไม่ครบ เล่นไม่ได้');
  });
  root.querySelector('[data-start]').focus({ preventScroll: true });

  return () => { if (stopChat) stopChat(); };
}
