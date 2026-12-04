import { esc } from '../components.js';
import { nextOnboardingScreen } from '../../core/onboarding.js';
import { tokenErrorText, syncStatusText, conflictSummaryHtml, TOKEN_HELP, TOKEN_WARN } from '../sync-text.js';
import { downloadText } from '../env.js';
import { todayLocal } from '../../core/dates.js';
import { pasteSetupHtml, wirePaste } from '../paste-setup.js';

export const SKIP_TEXT = 'เล่นแบบไม่ล็อกอิน';
export const INCOMPLETE_TEXT = 'ตั้งค่าไม่ครบ';
export const INCOMPLETE_HELP = 'เครื่องนี้ยังไม่ได้รับลิงก์ตั้งค่า วางลิงก์ตั้งค่าที่เจ้าของแอปส่งให้ในช่องด้านล่าง หรือเล่นต่อโดยไม่ล็อกอินได้เลย';
export const CLOUD_CONFIRM_TEXT = 'ข้อมูลบนคลาวด์จะมาแทนข้อมูลในเครื่องนี้ ระบบสำรองข้อมูลเดิมของเครื่องนี้ไว้ก่อน (เก็บ 3 ชุดล่าสุด) ถ้าสำรองไม่สำเร็จ จะไม่เปลี่ยนอะไรเลย';
export const BACKUP_BTN_TEXT = 'ดาวน์โหลดสำรองข้อมูลในเครื่องนี้';
export const backupFileName = (today) => `hello-daily-backup-${today}.json`;
export const CONFLICT_TEXT = 'repo ข้อมูลนี้มีข้อมูลของผู้เล่นอีกคนอยู่ ข้อมูลในเครื่องนี้และบนคลาวด์ยังอยู่ครบทั้งสองฝั่ง ไม่มีอะไรถูกทับ';

// Optional GitHub connection (first run, only when a setup link was loaded on this device): paste the access token. Never required: skip is always there.
// params.back (e.g. 'settings') = opened from there to sign in later; then success/skip returns there.
export function render(root, ctx) {
  const sync = ctx.sync;
  const back = ctx.params && ctx.params.back ? ctx.params.back : null;
  let alive = true;
  const go = () => ctx.navigate(back ?? nextOnboardingScreen(ctx.data, true));

  const frame = (inner) => {
    root.innerHTML = `<div class="login">
      <div class="splash"><div class="wm2">Hello<br>Daily</div><p>ฝึกอังกฤษวันละรอบ<br>ไม่ถึง 7 นาที</p></div>
      <div class="sheet">${inner}</div></div>`;
    root.querySelector('[data-skip]')?.addEventListener('click', leave); // form/incomplete
  };
  const skipBtn = `<button type="button" class="link back" data-skip>${esc(back ? 'ไว้ทีหลัง' : SKIP_TEXT)}</button>`;
  const offlineNote = '<p class="note">เล่นออฟไลน์ได้ ความก้าวหน้าจะซิงก์เมื่อมีเน็ต</p>';

  function incomplete(errText = '') {
    frame(`<h1 class="sheet-t">${esc(INCOMPLETE_TEXT)}</h1><p class="lead" role="status">${esc(INCOMPLETE_HELP)}</p>${pasteSetupHtml(errText)}${skipBtn}`);
    wirePaste(root, sync, (res) => { if (res.ok) form(''); else incomplete(res.text); });
    root.querySelector('[data-skip]').focus({ preventScroll: true });
  }

  function form(errText) {
    frame(`<h1 class="sheet-t">เชื่อม GitHub</h1>
      <p class="lead">${esc(TOKEN_HELP)}</p>
      <p class="note">${esc(TOKEN_WARN)}</p>
      <div class="pastebox">
        <label for="gh-token">โทเคน GitHub</label>
        <input id="gh-token" type="password" data-token autocomplete="one-time-code" autocapitalize="off" autocorrect="off" spellcheck="false">
        <button type="button" class="cta" data-connect>ตรวจสอบและเชื่อม</button>
        <p class="hintx err" role="alert" data-err${errText ? '' : ' hidden'}>${esc(errText)}</p></div>
      <div class="priv">เกมเก็บเฉพาะชื่อเล่นและความก้าวหน้าการเรียนไว้ใน repo ส่วนตัวของเจ้าของแอป ไม่เก็บข้อมูลอย่างอื่น</div>
      ${offlineNote}${skipBtn}`);
    const input = root.querySelector('[data-token]');
    root.querySelector('[data-connect]')?.addEventListener('click', () => connect(input));
    input?.focus?.({ preventScroll: true });
  }

  // Reads the pasted token, empties the field at once (it is never shown again), then verifies it with one real call.
  async function connect(input) {
    const text = input && typeof input.value === 'string' ? input.value : '';
    if (input) input.value = '';
    busy('กำลังตรวจสอบโทเคนกับ GitHub…');
    let res = null;
    try { res = await sync.connect(text); } catch { res = null; }
    if (!alive) return undefined;
    if (!res || !res.ok) return form(tokenErrorText(res && res.reason));
    justSignedIn = true;
    sync.markSignedIn(); // the token works; cleared again below if the first sync does not work out
    return runAndRoute();
  }

  let sums = null; // {local, cloud} summaries of the last different-player result
  let justSignedIn = false; // a token was obtained in this visit but the sync has not succeeded yet

  async function runAndRoute() {
    busy('กำลังซิงก์ข้อมูล…');
    const r = await sync.run();
    if (!alive) return undefined;
    return after(r);
  }

  // Skip stays available in every state, also while a request is stalled.
  function leave() {
    if (!back) { // a re-login from settings must not sign out a device that was signed in before
      if (justSignedIn) sync.signOut(); // first sync never succeeded: do not stay half signed in
      sync.markSkipped();
    }
    go();
  }
  const leaveBtn = `<button type="button" class="link back" data-leave>${esc(back ? 'ไว้ทีหลัง' : SKIP_TEXT)}</button>`;
  const wireLeave = () => root.querySelector('[data-leave]')?.addEventListener('click', leave);

  function busy(text) {
    frame(`<h1 class="sheet-t">เริ่มต้นใช้งาน</h1><p class="lead" role="status">${esc(text)}</p>${leaveBtn}`);
    wireLeave();
  }

  function stay(title, text, extra = '') {
    frame(`<h1 class="sheet-t">${esc(title)}</h1><p class="lead" role="alert">${esc(text)}</p>${extra}${leaveBtn}`);
    wireLeave();
  }

  function conflict(note) {
    stay('พบข้อมูลบนคลาวด์', note ? `${CONFLICT_TEXT} ${note}` : CONFLICT_TEXT,
      `${conflictSummaryHtml(sums && sums.local, sums && sums.cloud)}<button type="button" class="cta sign" data-keep>เก็บข้อมูลในเครื่องนี้ (ไม่ซิงก์)</button><button type="button" class="cta" data-cloud style="margin-top:12px">ใช้ข้อมูลจากคลาวด์ (ข้อมูลในเครื่องนี้จะถูกสำรองไว้)</button>`);
    root.querySelector('[data-keep]').addEventListener('click', () => { sync.signOut(); if (!back) sync.markSkipped(); go(); });
    root.querySelector('[data-cloud]').addEventListener('click', confirmCloud);
    root.querySelector('[data-keep]').focus({ preventScroll: true });
  }

  function confirmCloud() {
    stay('ใช้ข้อมูลจากคลาวด์?', CLOUD_CONFIRM_TEXT,
      `${conflictSummaryHtml(sums && sums.local, sums && sums.cloud)}<button type="button" class="cta sign" data-backup>${esc(BACKUP_BTN_TEXT)}</button><p class="note" role="status" data-bmsg></p><button type="button" class="cta" data-yes style="margin-top:12px">ยืนยันใช้ข้อมูลจากคลาวด์</button><button type="button" class="cta" data-no style="margin-top:12px">ยกเลิก</button>`);
    root.querySelector('[data-no]').addEventListener('click', () => conflict(''));
    root.querySelector('[data-backup]').addEventListener('click', () => {
      const text = ctx.store && typeof ctx.store.exportText === 'function' ? ctx.store.exportText(ctx.data) : '';
      const msg = root.querySelector('[data-bmsg]');
      if (!text) { if (msg) msg.textContent = 'ยังไม่มีข้อมูลในเครื่องนี้ให้สำรอง'; return; }
      downloadText(backupFileName(todayLocal()), text);
      if (msg) msg.textContent = `ดาวน์โหลดแล้ว ไฟล์ ${backupFileName(todayLocal())} ถ้าไม่เห็นไฟล์ ดูในแอป Files (ไฟล์)`;
    });
    root.querySelector('[data-yes]').addEventListener('click', async () => {
      busy('กำลังสำรองข้อมูลในเครื่องและโหลดข้อมูลจากคลาวด์…');
      const r = await sync.useCloud();
      if (!alive) return;
      if (r.status === 'synced') { justSignedIn = false; return go(); }
      return conflict(syncStatusText(r));
    });
    root.querySelector('[data-no]').focus({ preventScroll: true });
  }

  function after(r) {
    if (r.status === 'synced') { justSignedIn = false; return go(); }
    if (r.status === 'needs-signin') { sync.signOut(); justSignedIn = false; return form(tokenErrorText('bad token')); } // GitHub rejected the stored token: drop it and the flag
    if (r.reason === 'different-player') { sums = { local: r.local, cloud: r.cloud }; return conflict(''); }
    // offline or another failure: stay here (never route on silently while signed in), retry or skip
    stay(r.status === 'offline' ? 'ยังซิงก์ไม่ได้' : 'ซิงก์ไม่สำเร็จ', syncStatusText(r), '<button type="button" class="cta sign" data-again>ลองใหม่</button>');
    root.querySelector('[data-again]').addEventListener('click', runAndRoute);
    root.querySelector('[data-again]').focus({ preventScroll: true });
    return undefined;
  }

  if (!sync || !sync.configured) incomplete(); else form('');
  return () => { alive = false; };
}
