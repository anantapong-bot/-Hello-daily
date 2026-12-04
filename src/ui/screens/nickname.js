import { validateNickname, nextOnboardingScreen } from '../../core/onboarding.js';
import { esc, routeHtml } from '../components.js';

// First run: step 1 of 3 (nickname -> placement). From the profile (params.edit) it only renames.
export function render(root, ctx) {
  const edit = Boolean(ctx.params && ctx.params.edit);
  const cur = ctx.data.nickname;
  root.innerHTML = `<form class="screen play nick" novalidate>
    <div class="top">${edit ? '' : `${routeHtml(3, 0)}<div class="meta"><span>ขั้นตั้งต้น 1 จาก 3</span><span class="badge">ชื่อเล่น</span></div>`}</div>
    <div class="mid">
      <h1 class="big">${edit ? 'เปลี่ยนชื่อเล่น' : 'ให้เรียกคุณว่าอะไรดี'}</h1>
      <label class="sub" for="nick">ชื่อเล่น ใช้ในเกมเท่านั้น</label>
      <input class="field" id="nick" name="nick" type="text" maxlength="40" autocomplete="off" autocapitalize="words" spellcheck="false" value="${esc(cur)}" aria-describedby="nick-msg">
      <div class="hintx" id="nick-msg" role="status">ชื่อนี้แสดงในเกม ใช้ภาษาไทยหรืออังกฤษได้ 1 ถึง 20 ตัวอักษร เปลี่ยนทีหลังได้ในหน้าโปรไฟล์</div>
    </div>
    <div class="bot">
      <button type="submit" class="cta">${edit ? 'บันทึก' : 'ต่อไป'}</button>
      ${edit ? '<button type="button" class="link back" data-cancel>ยกเลิก</button>' : ''}
    </div>
  </form>`;

  const form = root.querySelector('form');
  const input = root.querySelector('#nick');
  const msg = root.querySelector('#nick-msg');
  let saved = false;

  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.isComposing || e.keyCode === 229) return; // IME composition: let it commit text, do not submit
    e.preventDefault();
    if (form.requestSubmit) form.requestSubmit(); // iOS < 16 has no requestSubmit
    else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (saved) return;
    const r = validateNickname(input.value);
    if (!r.ok) {
      msg.textContent = 'กรอกชื่อเล่น 1 ถึง 20 ตัวอักษร';
      msg.classList.add('err');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    saved = true;
    const next = { ...ctx.data, nickname: r.value, updatedAt: Date.now() };
    ctx.update(next); // also persists a brand-new default player
    ctx.navigate(edit ? 'profile' : nextOnboardingScreen(next, true));
  });
  input.addEventListener('input', () => {
    if (input.hasAttribute('aria-invalid')) {
      input.removeAttribute('aria-invalid');
      msg.classList.remove('err');
    }
  });
  root.querySelector('[data-cancel]')?.addEventListener('click', () => ctx.navigate('profile'));
  input.focus({ preventScroll: true });
  input.select();
  return undefined;
}
