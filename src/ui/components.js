// Pure HTML-string helpers (no DOM), so they can be unit-tested in Node.
export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Railway progress: n stops; index < at = done, index === at = now.
export function routeHtml(n, at, dark = false) {
  let h = `<div class="route${dark ? ' dark' : ''}">`;
  for (let i = 0; i < n; i++) {
    if (i > 0) h += `<i class="seg${i <= at ? ' done' : ''}"></i>`;
    h += `<i class="stop${i < at ? ' done' : i === at ? ' now' : ''}"></i>`;
  }
  return h + '</div>';
}

export const SPK_SVG = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
export const CHK_SVG = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Keyboard map for the round. step: 'read' | 'listen' | 'arrange' | 'banner' (wrong-answer banner showing).
export function keyAction(key, step) {
  if (step !== 'read' && step !== 'listen' && step !== 'arrange' && step !== 'banner') return null;
  if (key === 'Enter') return step === 'listen' ? null : 'confirm';
  if (step === 'listen' && (key === '1' || key === '2' || key === '3')) return `choose-${Number(key) - 1}`;
  if (key === 'Backspace') return step === 'arrange' ? 'undo' : null;
  if (key === ' ') return step === 'read' || step === 'listen' ? 'replay' : null;
  return null;
}

// Desktop side navigation (station line). Hidden below 1000 px by CSS (display:none).
// modes = availableModes(...) result: hidden modes are left out, locked ones show a lock instead of a button.
export function navStops(modes = []) {
  const by = Object.fromEntries(modes.map((m) => [m.id, m]));
  const mode = (id, label, screen = id) => {
    const m = by[id] || { locked: true, hidden: false };
    return m.hidden ? [] : [{ screen, label, locked: m.locked }];
  };
  return [
    { screen: 'home', label: 'หน้าแรก' },
    ...mode('arcade', 'Arcade'),
    ...mode('pairs', 'เกมคำศัพท์'),
    ...mode('falling', 'คำร่วง'),
    ...mode('survival', 'Survival'),
    ...mode('story', 'Story', 'story-map'),
    ...mode('dialogue', 'บทสนทนา', 'dialogue-list'),
    { screen: 'grammar', label: 'ไวยากรณ์' },
    { screen: 'weekly', label: 'สรุปรายสัปดาห์' },
    { screen: 'profile', label: 'โปรไฟล์' },
    { screen: 'settings', label: 'ตั้งค่า' },
  ];
}

// Screens that show the side nav; round, placement, nickname and summary run without it.
export const NAV_SCREENS = ['home', 'grammar', 'weekly', 'profile', 'settings'];

export function sideNavHtml(current, modes = []) {
  const items = navStops(modes).map((s) => {
    if (s.locked) return `<li class="stop-soon"><span>${esc(s.label)}</span><small>ล็อก</small></li>`;
    const on = s.screen === current;
    return `<li><button type="button" class="stop-b${on ? ' on' : ''}" data-nav="${s.screen}"${on ? ' aria-current="page"' : ''}>${esc(s.label)}</button></li>`;
  }).join('');
  return `<nav class="sidenav" aria-label="เมนูหลัก"><div class="logo"><i></i>Hello Daily</div><ul class="stops">${items}</ul></nav>`;
}

// Thai text for the persistent notice shown when a save did not go through (or replaced someone else's data).
export function saveErrorText(code) {
  if (code === 'unreadable-data') {
    return 'พักการบันทึกไว้ เพราะอ่านข้อมูลที่บันทึกไว้จากเวอร์ชันอื่นไม่ได้ ข้อมูลเดิมยังไม่ถูกแตะ ปิดแล้วเปิดแอปใหม่ แล้วกด ส่งออกไฟล์ดิบ ก่อนทำอย่างอื่น ';
  }
  if (code === 'player-replaced') {
    return 'ข้อมูลของผู้เล่นอีกคนที่เคยอยู่บนเครื่องนี้ถูกแทนที่แล้ว เก็บสำเนาสำรองไว้ให้ในเครื่อง ';
  }
  return 'บันทึกความคืบหน้าไม่สำเร็จ พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้ ใช้ส่งออกไฟล์สำรองในหน้าตั้งค่า ';
}
