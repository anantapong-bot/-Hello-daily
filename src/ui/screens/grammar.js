import { esc, SPK_SVG } from '../components.js';

export async function loadGrammar(fetchFn = fetch) {
  const res = await fetchFn('content/grammar.json');
  if (!res.ok) throw new Error(`grammar: ${res.status}`);
  return res.json();
}

export function render(root, ctx) {
  let alive = true;
  let topics = null;
  let openId = null;
  let failed = false;

  function paint(focusSel) {
    if (!alive) return;
    if (failed) {
      root.innerHTML = `<div class="screen grammar"><div class="topbar"><button type="button" class="link back" data-home>กลับหน้าแรก</button></div>
        <p class="note" role="alert">โหลดบทไวยากรณ์ไม่สำเร็จ ลองใหม่อีกครั้ง</p></div>`;
    } else if (!topics) {
      root.innerHTML = `<div class="screen grammar"><div class="topbar"><button type="button" class="link back" data-home>กลับหน้าแรก</button></div>
        <p class="note">กำลังโหลด</p></div>`;
    } else if (openId) {
      const t = topics.find((x) => x.id === openId);
      root.innerHTML = `<div class="screen grammar">
        <div class="topbar"><button type="button" class="link back" data-list>กลับไปรายการ</button></div>
        <h1 class="gh" tabindex="-1">${esc(t.title)}</h1>
        <p class="gbody">${esc(t.body)}</p>
        <h4 class="rev-h">ตัวอย่างประโยค</h4>
        ${t.examples.map((e, i) => `<div class="rev"><button type="button" class="sp" data-say="${i}" aria-label="ฟังประโยค ${esc(e.en)}">${SPK_SVG}</button>
          <div><div class="rv-en">${esc(e.en)}</div><div class="rv-th">${esc(e.th)}</div></div></div>`).join('')}
      </div>`;
    } else {
      root.innerHTML = `<div class="screen grammar">
        <div class="topbar"><button type="button" class="link back" data-home>กลับหน้าแรก</button></div>
        <h1 class="gh" tabindex="-1">ไวยากรณ์</h1>
        <p class="note">เลือกหัวข้อที่อยากอ่าน เปิดอ่านเมื่อไรก็ได้</p>
        <ul class="glist">${topics.map((t) => `<li><button type="button" class="grow-btn" data-topic="${esc(t.id)}">${esc(t.title)}</button></li>`).join('')}</ul>
      </div>`;
    }
    root.querySelector('[data-home]')?.addEventListener('click', () => ctx.navigate('home'));
    root.querySelector('[data-list]')?.addEventListener('click', () => { const id = openId; openId = null; paint(`[data-topic="${id}"]`); });
    for (const b of root.querySelectorAll('[data-topic]')) b.addEventListener('click', () => { openId = b.dataset.topic; paint('.gh'); });
    for (const b of root.querySelectorAll('[data-say]')) {
      const t = topics.find((x) => x.id === openId);
      b.addEventListener('click', () => ctx.speak(t.examples[Number(b.dataset.say)].en, 'normal'));
    }
    const f = root.querySelector(focusSel || '.gh') || root.querySelector('button');
    if (f) f.focus({ preventScroll: true });
  }

  paint();
  loadGrammar().then((t) => { topics = t; paint(); }).catch(() => { failed = true; paint(); });
  return () => { alive = false; };
}
