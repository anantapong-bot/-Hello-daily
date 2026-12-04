// Small shared pieces of the play screens (arcade, pairs, falling). Game logic stays in the screens.
import { FUN_DAILY_CAP } from '../core/play.js';
import { esc } from './components.js';

export const PLAYER_CHANGED_TEXT = 'ข้อมูลผู้เล่นเปลี่ยนไประหว่างเล่น ผลรอบนี้ไม่ถูกบันทึก';

// Texts shared by several screens (kept here so a screen never imports another screen).
export const ARCADE_LOCKED_TEXT = 'เล่นรอบประจำวันก่อน แล้วเกมนี้จะเปิด';
export const WORDS_LOCKED_TEXT = 'เล่นรอบประจำวันให้มากขึ้น แล้วเกมนี้จะเปิด';
export const VOCAB_FAILED_TEXT = 'โหลดคำศัพท์ไม่ได้ ลองรีเฟรชหน้านี้อีกครั้ง';
export const MAP_FAILED_TEXT = 'โหลดแผนที่ภารกิจไม่สำเร็จ ลองรีเฟรชหน้านี้อีกครั้ง';

export const msgHtml = (text) => `<div class="msg"><p>${esc(text)}</p><button type="button" class="cta" data-home>กลับหน้าแรก</button></div>`;

// Full-screen message with a home button.
export function msg(root, ctx, text) {
  root.innerHTML = msgHtml(text);
  root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
  return undefined;
}

export const pauseMenuHtml = (note) => `<div class="overlay" role="dialog" aria-modal="true" aria-label="พักเกม"><div class="card">
      <h3>พักเกมอยู่</h3><p>${esc(note)}</p>
      <button type="button" class="cta sign" data-resume>เล่นต่อ</button>
      <button type="button" class="cta quit" data-quit>ออกจากเกม</button></div></div>`;

// Points row (with the daily-cap note) and the again/home buttons shared by every result view.
export const resultFooterHtml = (awarded, raw, labels = {}) => `<div class="rrow pts"><span>แต้มที่ได้${awarded < raw ? esc(` (เต็มวันละ ${FUN_DAILY_CAP} แต้มแล้ว)`) : ''}</span><b>+${awarded}</b></div>
      <div class="res-btns"><button type="button" class="cta sign" data-again>${esc(labels.again || 'เล่นอีกครั้ง')}</button>
        <button type="button" class="cta quit" data-home>${esc(labels.home || 'กลับหน้าแรก')}</button></div>`;

// Runs write() only while the loaded player is still the one who started the round.
// Otherwise shows the notice and returns null (nothing written). Else returns write()'s value.
export function guardedCommit(root, ctx, startId, write) {
  if (ctx.data.id !== startId) { msg(root, ctx, PLAYER_CHANGED_TEXT); return null; }
  return write();
}

// Calls onHide (tab hidden), onShow (tab visible again) and onBlur (window lost focus). Returns the remover.
export function watchFocus({ onHide, onShow, onBlur }, doc = document, win = window) {
  const onVis = () => { if (doc.visibilityState === 'hidden') onHide(); else onShow(); };
  doc.addEventListener('visibilitychange', onVis);
  win.addEventListener('blur', onBlur);
  return () => { doc.removeEventListener('visibilitychange', onVis); win.removeEventListener('blur', onBlur); };
}
