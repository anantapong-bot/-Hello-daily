// "Paste the setup link" box: the installed iPhone app has its own storage and no address bar, so it cannot open a #setup= link.
// Used by the login screen (no setup yet) and by settings. The pasted text is never shown again or logged.
import { esc } from './components.js';

export const PASTE_LABEL = 'วางลิงก์ตั้งค่า (หรือรหัสหลัง #setup=)';
export const PASTE_BUTTON = 'บันทึกการตั้งค่า';
export const PASTE_OK_TEXT = 'บันทึกการตั้งค่าแล้ว';
export function pasteErrorText(reason) {
  if (reason === 'save-failed') return 'เครื่องนี้บันทึกการตั้งค่าไม่ได้ (พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้)';
  return 'ลิงก์หรือรหัสตั้งค่าไม่ถูกต้อง ขอลิงก์ใหม่จากเจ้าของแอป';
}

export const pasteSetupHtml = (errText = '') => `<div class="pastebox">
  <label for="paste-setup">${esc(PASTE_LABEL)}</label>
  <input id="paste-setup" type="text" data-paste autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="url">
  <button type="button" class="cta" data-paste-btn>${esc(PASTE_BUTTON)}</button>
  <p class="hintx err" role="alert" data-paste-err${errText ? '' : ' hidden'}>${esc(errText)}</p></div>`;

// Pure: runs the pasted text through the sync api. Returns {ok:true} or {ok:false, text}. Never throws.
export function submitPaste(sync, text) {
  let r = null;
  try { r = sync && typeof sync.applySetup === 'function' ? sync.applySetup(text) : null; } catch { r = null; }
  return r && r.ok ? { ok: true } : { ok: false, text: pasteErrorText(r && r.reason) };
}

// Wires the box inside `root`. onResult(res) gets {ok} / {ok:false,text}; the input is emptied right after it is read.
export function wirePaste(root, sync, onResult) {
  const input = root.querySelector('[data-paste]');
  const btn = root.querySelector('[data-paste-btn]');
  if (!input || !btn) return;
  btn.addEventListener('click', () => {
    const text = typeof input.value === 'string' ? input.value : '';
    input.value = '';
    onResult(submitPaste(sync, text));
  });
}
