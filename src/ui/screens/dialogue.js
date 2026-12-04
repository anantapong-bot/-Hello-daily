import { todayLocal } from '../../core/dates.js';
import { dialogueMode, startDialogue, score, finishDialogue, ARRANGE_AT } from '../../core/dialogue.js';
import { LOAD_FAILED_TEXT, entryOf } from '../../core/dialogue-view.js';
import { playSfx, sfxEnabled } from '../../audio/sfx.js';
import { msg, guardedCommit } from '../play-shell.js';
import { mountDialogue } from '../dialogue-chat.js';
import { mediaQuery } from '../env.js';

export function render(root, ctx) {
  const all = ctx.dialogues || [];
  if (ctx.dialoguesFailed || !all.length) return msg(root, ctx, LOAD_FAILED_TEXT);
  const id = ctx.params && ctx.params.id;
  const dlg = all.find((d) => d.id === id);
  if (!dlg) return msg(root, ctx, 'ไม่พบบทสนทนานี้');
  const mode = dialogueMode(ctx.data, id); // fixed at start: a replay after a good score is the arrange mode
  if (!startDialogue(dlg, mode, Math.random)) return msg(root, ctx, 'บทสนทนานี้ข้อมูลไม่ครบ เล่นไม่ได้');

  const mm = mediaQuery();
  const startId = ctx.data.id; // another player loaded mid-dialogue must not receive this result
  const today = todayLocal();

  // Writes the (possibly partial) result. Returns { awarded, prevBest, hadPlays } or null (player changed: nothing written).
  function commit(s) {
    return guardedCommit(root, ctx, startId, () => {
      const before = entryOf(ctx.data, dlg.id);
      const r = finishDialogue(ctx.data, dlg.id, s, today, Date.now());
      if (r.data !== ctx.data) ctx.update(r.data);
      return { awarded: r.awarded, raw: r.raw, prevBest: before ? before.best : 0, hadPlays: Boolean(before && before.plays > 0) };
    });
  }

  function onFinish(s) {
    const sc = score(s);
    const w = commit(s);
    if (w === null) return;
    playSfx('end', sfxEnabled(ctx.data, mm));
    ctx.navigate('dialogue-result', {
      id: dlg.id, score: sc.score, correct: sc.correct, total: sc.total, awarded: w.awarded, raw: w.raw,
      prevBest: w.prevBest, newBest: w.hadPlays && sc.score > w.prevBest,
      unlockedArrange: sc.score >= ARRANGE_AT && w.prevBest < ARRANGE_AT,
    });
  }

  // Quit grades the answers so far like a normal finish; zero answered you turns records nothing.
  function onQuit(s) {
    if (s.results.length > 0 && commit(s) === null) return;
    ctx.navigate('home');
  }

  return mountDialogue(root, ctx, dlg, { mode, onFinish, onQuit });
}
