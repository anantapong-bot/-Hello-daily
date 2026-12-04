import { todayLocal } from '../../core/dates.js';
import { esc } from '../components.js';
import { setRate, setSfx } from '../../core/playerdata.js';
import { sfxEnabled } from '../../audio/sfx.js';
import { routeAfterImport } from '../../core/onboarding.js';
import { mediaQuery, downloadText } from '../env.js';
import { syncStatusText, lastSyncedText } from '../sync-text.js';
import { pasteSetupHtml, wirePaste, PASTE_OK_TEXT } from '../paste-setup.js';

export const CONFIRM_TEXT = 'ถ้าไฟล์เป็นของผู้เล่นคนเดียวกับเครื่องนี้ ความคืบหน้าจะถูกรวมกัน ประโยคที่เรียนแล้วใช้ฝั่งที่อัปเดตล่าสุด วันที่เล่นตรงกันเก็บรอบที่ได้แต้มสูงกว่า ส่วนชื่อเล่น ตั้งค่า และระดับใช้ของฝั่งที่ใหม่กว่า ถ้าเป็นของผู้เล่นคนอื่น ข้อมูลบนเครื่องนี้จะถูกแทนที่ ระบบเก็บสำรองข้อมูลก่อนหน้าไว้ให้ 3 ชุดล่าสุด';
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const exportFileName = (today) => `hello-daily-${today}.json`;
export const importTooLarge = (size) => size > MAX_IMPORT_BYTES;
export function thaiReason(reason) {
  const r = String(reason ?? '');
  if (r.startsWith('not valid JSON')) return 'ไฟล์ไม่ใช่ JSON';
  if (r.startsWith('unsupported schema')) return 'เวอร์ชันข้อมูลไม่รองรับ';
  if (r.startsWith('empty input')) return 'ไฟล์ว่างเปล่า';
  if (/^\w*Error: /.test(r) || /quota/i.test(r)) return 'พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้'; // the write failed, the file was fine
  return 'รูปแบบข้อมูลไม่ถูกต้อง';
}

export function render(root, ctx) {
  let msg = '';           // status line (role=status)
  let msgBad = false;
  let msgHint = '';
  let msgTitle = '';
  let pending = null;     // { name, text } waiting for confirm
  let alive = true;
  let syncing = false;
  let syncMsg = '';       // sync/sign-out status line (role=status)
  let pasteErr = '';      // paste-setup error (never echoes the pasted text)

  function paint(focusSel) {
    if (!alive) return;
    ctx.holdRender(Boolean(pending)); // another tab must not redraw this screen while an import awaits confirmation
    const slow = ctx.data.settings.rate === 'slow';
    const mm = mediaQuery();
    const sfxOn = sfxEnabled(ctx.data, mm);
    const sy = ctx.sync;
    const signedIn = Boolean(sy && sy.configured && sy.signedIn());
    const needsSignin = !syncing && sy?.lastResult()?.status === 'needs-signin';
    const conflict = !syncing && sy?.lastResult()?.reason === 'different-player';
    const pasteHtml = `<section class="set"><h4>เชื่อมบัญชี GitHub</h4>
        <p class="note">ถ้าเจ้าของแอปส่งลิงก์ตั้งค่าให้ วางลิงก์ในช่องนี้เพื่อเปิดการเชื่อม GitHub และซิงก์ (แอปบนหน้าจอโฮมเปิดลิงก์ตรงๆ ไม่ได้)</p>
        ${pasteSetupHtml(pasteErr)}
        <p class="note" role="status" data-syncmsg>${esc(syncMsg)}</p></section>`;
    const syncHtml = !sy ? '' : !sy.configured ? pasteHtml : `<section class="set"><h4>เชื่อมบัญชี GitHub</h4>
        ${signedIn ? `<p class="note" data-status>เชื่อม GitHub แล้ว โทเคนเก็บอยู่ในเครื่องนี้เท่านั้น</p>
        <p class="note" data-last>${esc(lastSyncedText(sy.lastSynced()))}</p>
        <div class="setbtns">
          <button type="button" class="cta sign" data-sync${syncing ? ' disabled' : ''}>${syncing ? 'กำลังซิงก์…' : 'ซิงก์ตอนนี้'}</button>
          ${needsSignin ? '<button type="button" class="cta" data-login>วางโทเคนอีกครั้ง</button>' : ''}
          ${conflict ? '<button type="button" class="cta" data-login>เลือกข้อมูลที่จะใช้</button>' : ''}
          <button type="button" class="link" data-signout>ออกจากระบบ</button>
        </div>` : `<p class="note">เชื่อม GitHub เพื่อเก็บความก้าวหน้าไว้บนคลาวด์ส่วนตัวและใช้ได้หลายเครื่อง ไม่เชื่อมก็เล่นได้ปกติ</p>
        <div class="setbtns"><button type="button" class="cta" data-login>เชื่อม GitHub</button></div>`}
        <p class="note" role="status" data-syncmsg>${esc(syncMsg)}</p></section>`;
    root.innerHTML = `<div class="screen settings">
      <div class="topbar"><button type="button" class="link back" data-home>กลับหน้าแรก</button></div>
      <h1 class="gh" tabindex="-1">ตั้งค่า</h1>
      <section class="set"><h4>ความเร็วเสียง</h4>
        <div class="speed" role="group" aria-label="ความเร็วเสียง">
          <button type="button" data-rate="slow" class="${slow ? 'on' : ''}" aria-pressed="${slow}">ช้า</button>
          <button type="button" data-rate="normal" class="${slow ? '' : 'on'}" aria-pressed="${!slow}">ปกติ</button>
        </div></section>
      <section class="set"><h4>เสียงเอฟเฟกต์</h4>
        <div class="speed" role="group" aria-label="เสียงเอฟเฟกต์">
          <button type="button" data-sfx="on" class="${sfxOn ? 'on' : ''}" aria-pressed="${sfxOn}">เปิด</button>
          <button type="button" data-sfx="off" class="${sfxOn ? '' : 'on'}" aria-pressed="${!sfxOn}">ปิด</button>
        </div>
        <p class="note">เสียงสั้นๆ ในเกม (อาร์เคด จับคู่ คำร่วง) ไม่กระทบเสียงอ่านประโยค</p></section>
      ${syncHtml}
      <section class="set"><h4>ข้อมูลของคุณ</h4>
        <p class="note">ส่งออกเก็บไว้เป็นไฟล์สำรอง หรือนำเข้าไฟล์ที่เคยส่งออกไว้</p>
        <div class="setbtns">
          <button type="button" class="cta sign" data-export>ส่งออกข้อมูล</button>
          <button type="button" class="cta" data-import>นำเข้าข้อมูล</button>
        </div>
        <input type="file" accept="application/json,.json" data-file hidden>
        ${pending ? `<div class="confirm" role="alertdialog" aria-labelledby="cf-t">
          <b id="cf-t">นำเข้าไฟล์ ${esc(pending.name)}</b>
          <p>${CONFIRM_TEXT}</p>
          <div class="setbtns"><button type="button" class="cta" data-confirm>ยืนยันนำเข้า</button>
          <button type="button" class="link" data-cancel>ยกเลิก</button></div></div>` : ''}
        <p class="note ${msgBad ? 'bad' : ''}" role="status" data-msg${msgTitle ? ` title="${esc(msgTitle)}"` : ''}>${esc(msg)}</p>
        ${msgHint ? `<p class="note">${esc(msgHint)}</p>` : ''}
      </section>
    </div>`;

    root.querySelector('[data-home]').addEventListener('click', () => ctx.navigate('home'));
    for (const b of root.querySelectorAll('[data-rate]')) {
      b.addEventListener('click', () => {
        if (ctx.data.settings.rate === b.dataset.rate) return;
        ctx.update(setRate(ctx.data, b.dataset.rate, Date.now()));
        paint(`[data-rate="${b.dataset.rate}"]`);
      });
    }
    for (const b of root.querySelectorAll('[data-sfx]')) {
      b.addEventListener('click', () => {
        const want = b.dataset.sfx === 'on';
        if (sfxOn !== want) ctx.update(setSfx(ctx.data, want, Date.now()));
        paint(`[data-sfx="${b.dataset.sfx}"]`);
      });
    }
    wirePaste(root, sy, (res) => {
      if (res.ok) { pasteErr = ''; syncMsg = PASTE_OK_TEXT; paint('[data-login]'); } else { pasteErr = res.text; paint('[data-paste]'); }
    });
    root.querySelector('[data-sync]')?.addEventListener('click', doSync);
    root.querySelector('[data-login]')?.addEventListener('click', () => ctx.navigate('login', { back: 'settings' }));
    root.querySelector('[data-signout]')?.addEventListener('click', () => {
      ctx.sync.signOut();
      syncMsg = 'ออกจากระบบแล้ว ลบโทเคนออกจากเครื่องนี้แล้ว ข้อมูลในเครื่องนี้ยังอยู่ครบ';
      paint('[data-login]');
    });
    root.querySelector('[data-export]').addEventListener('click', doExport);
    const file = root.querySelector('[data-file]');
    root.querySelector('[data-import]').addEventListener('click', () => file.click());
    file.addEventListener('change', () => onPick(file));
    root.querySelector('[data-confirm]')?.addEventListener('click', doImport);
    root.querySelector('[data-cancel]')?.addEventListener('click', () => { pending = null; msg = ''; paint('[data-import]'); });
    (root.querySelector(focusSel || '.gh') || root.querySelector('button')).focus({ preventScroll: true });
  }

  function say(text, bad, focusSel, hint = '', title = '') { msg = text; msgBad = bad; msgHint = hint; msgTitle = title; paint(focusSel); }

  async function doSync() {
    if (syncing) return;
    syncing = true;
    syncMsg = '';
    paint('[data-sync]');
    const r = await ctx.sync.run();
    syncing = false;
    if (!alive) return;
    syncMsg = syncStatusText(r);
    paint(r.status === 'needs-signin' ? '[data-login]' : '[data-sync]');
  }

  function doExport() {
    const text = ctx.store.exportText(ctx.data); // the data on screen, even if the last save failed
    if (!text) return say('ยังไม่มีข้อมูลให้ส่งออก', true, '[data-export]');
    downloadText(exportFileName(todayLocal()), text);
    say(`ส่งออกแล้ว ไฟล์ ${exportFileName(todayLocal())}`, false, '[data-export]', 'ถ้าไม่เห็นไฟล์ ให้ดูในแอป Files (ไฟล์) หรือใช้ปุ่มแชร์เพื่อบันทึกไว้');
  }

  async function onPick(input) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    pending = null;
    if (importTooLarge(f.size)) return say('ไฟล์ใหญ่เกิน 2 MB ไม่ใช่ไฟล์ข้อมูลของเกมนี้', true, '[data-import]');
    try {
      const text = await f.text();
      if (!alive) return;
      pending = { name: f.name, text };
      say('', false, '[data-confirm]');
    } catch {
      say('อ่านไฟล์ไม่สำเร็จ ลองเลือกไฟล์ใหม่', true, '[data-import]');
    }
  }

  function doImport() {
    const text = pending.text;
    pending = null;
    const r = ctx.store.importText(text);
    if (!r.ok) return say(`นำเข้าไม่สำเร็จ ข้อมูลเดิมยังอยู่ครบ เหตุผล: ${thaiReason(r.reason)}`, true, '[data-import]', '', String(r.reason));
    const fresh = ctx.reload();
    ctx.navigate(routeAfterImport(fresh), { notice: 'นำเข้าข้อมูลสำเร็จ' });
  }

  const onKey = (e) => { if (e.key === 'Escape' && pending) { pending = null; msg = ''; paint('[data-import]'); } };
  document.addEventListener('keydown', onKey);
  paint();
  return () => { alive = false; ctx.holdRender(false); document.removeEventListener('keydown', onKey); };
}
