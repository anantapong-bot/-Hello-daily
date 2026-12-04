import { MAX_HEARTS, STAGE_SIZE } from '../core/survival.js';

const RAIL_STOPS = 5;

// Coral hearts; the label is the only thing a screen reader needs.
export function heartsHtml(n, cls = '') {
  const left = Math.max(0, Math.min(MAX_HEARTS, n));
  let h = `<div class="hearts ${cls}" role="img" aria-label="หัวใจเหลือ ${left}">`;
  for (let i = 0; i < MAX_HEARTS; i++) h += `<span aria-hidden="true"${i < left ? '' : ' class="lost"'}>♥</span>`;
  return h + '</div>';
}

// The route grows as the stage rises: five stations ending one past the current stage, the line runs to the
// current one and a little further for every correct answer inside the stage.
export function railHtml(stage, streakInStage = 0) {
  const start = Math.max(1, stage - (RAIL_STOPS - 2));
  const pos = (i) => 6 + i * 18;
  const now = stage - start;
  const frac = Math.max(0, Math.min(1, streakInStage / STAGE_SIZE));
  let h = `<div class="rail" aria-hidden="true"><div class="tk"></div><div class="tk on" style="width:${(pos(now) + frac * 18).toFixed(1)}%"></div>`;
  for (let i = 0; i < RAIL_STOPS; i++) h += `<i class="st${i < now ? ' done' : i === now ? ' now' : ' nx'}" style="left:${pos(i)}%"></i>`;
  for (let i = 0; i < RAIL_STOPS; i++) h += `<b class="lb${i === now ? ' now' : ''}" style="left:${pos(i)}%">${start + i}</b>`;
  return h + '<div class="fade"></div></div>';
}
