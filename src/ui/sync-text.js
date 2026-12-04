import { esc } from './components.js';

// Thai texts for the login and settings screens (kept out of the screens so neither imports the other).
export const TOKEN_HELP = 'วางโทเคนที่สร้างจาก GitHub (ขึ้นต้นด้วย github_pat_) โทเคนเหมือนกุญแจบ้าน เก็บไว้ในเครื่องนี้เท่านั้น ไม่ถูกส่งไปที่อื่นนอกจาก GitHub และไม่ติดไปกับไฟล์ส่งออกหรือลิงก์ใดๆ ต้องวางใหม่ทีละเครื่อง';
export const TOKEN_WARN = 'อย่าส่งโทเคนให้ใคร ถ้าเครื่องหาย ให้เข้า GitHub แล้วลบโทเคนนี้ทิ้ง (Settings > Developer settings > Personal access tokens)';

// Why connecting with a pasted token failed. Fixed Thai strings only: nothing from GitHub is shown.
export function tokenErrorText(code) {
  if (code === 'shape') return 'โทเคนไม่ถูกรูปแบบ ต้องขึ้นต้นด้วย github_pat_ (หรือ ghp_) ไม่มีช่องว่าง ลองคัดลอกใหม่ทั้งหมด';
  if (code === 'bad token') return 'GitHub ไม่รับโทเคนนี้ (ผิด หมดอายุ หรือถูกลบแล้ว) สร้างโทเคนใหม่แล้ววางอีกครั้ง';
  if (code === 'forbidden') return 'โทเคนนี้ไม่มีสิทธิ์ใน repo ข้อมูล หรือ GitHub จำกัดการเรียกชั่วคราว ตรวจว่าเลือก Contents: Read and write แล้วลองใหม่ภายหลัง';
  if (code === 'not found') return 'ไม่พบ repo ข้อมูลตามลิงก์ตั้งค่า หรือโทเคนนี้มองไม่เห็น repo นั้น ตรวจชื่อ repo และว่าโทเคนเลือก repo ถูกตัว';
  if (code === 'offline') return 'ตรวจสอบไม่ได้เพราะออฟไลน์หรือเน็ตช้า ลองใหม่เมื่อมีเน็ต';
  if (code === 'save-failed') return 'เครื่องนี้บันทึกโทเคนไม่ได้ (พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้)';
  return 'เชื่อม GitHub ไม่สำเร็จ ลองใหม่';
}

// Status line for a sync result {status, reason}. null/undefined -> ''.
export function syncStatusText(r) {
  if (!r) return '';
  if (r.status === 'synced') return 'ซิงก์สำเร็จ';
  if (r.status === 'offline') return 'ออฟไลน์อยู่ ข้อมูลในเครื่องยังอยู่ครบ จะซิงก์เมื่อมีเน็ต';
  if (r.status === 'needs-signin') return 'ต้องวางโทเคน GitHub ใหม่ก่อนจึงจะซิงก์ได้ (โทเคนอาจหมดอายุหรือถูกลบ)';
  if (r.reason === 'different-player') return 'repo นี้มีข้อมูลของผู้เล่นอีกคนอยู่ ไม่ได้ซิงก์เพื่อกันข้อมูลทับกัน';
  if (r.reason === 'newer-schema') return 'ข้อมูลบนคลาวด์ใหม่กว่าเวอร์ชันของแอปนี้ รีเฟรชหน้านี้เพื่ออัปเดตแอปก่อน';
  if (r.reason === 'forbidden') return 'GitHub ไม่อนุญาต อาจเพราะโทเคนไม่มีสิทธิ์ Contents: Read and write หรือเรียกถี่เกินไป ข้อมูลในเครื่องยังอยู่ครบ ลองใหม่ภายหลัง';
  if (r.reason === 'not-found') return 'ไม่พบ repo ข้อมูลบน GitHub ตรวจชื่อ repo ในลิงก์ตั้งค่าและว่าโทเคนมองเห็น repo นั้น ข้อมูลในเครื่องยังอยู่ครบ';
  if (r.reason === 'rejected') return 'GitHub ปฏิเสธข้อมูลที่ส่ง (ไม่ใช่เรื่องไฟล์ชนกัน) ข้อมูลในเครื่องยังอยู่ครบ ลองใหม่ภายหลัง ถ้ายังไม่หายให้แจ้งเจ้าของแอป';
  if (r.reason === 'conflict') return 'มีการแก้ไฟล์บน GitHub ระหว่างซิงก์ ข้อมูลในเครื่องยังอยู่ครบ กดซิงก์ใหม่อีกครั้ง';
  if (r.reason === 'too-large') return 'ข้อมูลใหญ่เกินกว่าที่คลาวด์รับได้ จึงยังไม่ซิงก์ ข้อมูลในเครื่องยังอยู่ครบ ส่งออกไฟล์เก็บไว้ได้ในหน้าตั้งค่า';
  if (r.reason === 'backup-failed') return 'สำรองข้อมูลในเครื่องไม่สำเร็จ (พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้) จึงไม่ได้เปลี่ยนอะไร ข้อมูลในเครื่องยังอยู่ครบ';
  if (r.reason === 'no-cloud-data') return 'ยังไม่มีข้อมูลบนคลาวด์ให้ใช้';
  if (r.reason === 'local-unreadable') return 'อ่านข้อมูลในเครื่องไม่ได้ จึงยังไม่ซิงก์';
  if (r.reason === 'save-failed') return 'บันทึกในเครื่องไม่สำเร็จ (พื้นที่เก็บข้อมูลเต็มหรือถูกปิดไว้) จึงยังไม่ซิงก์';
  return 'ซิงก์ไม่สำเร็จ ข้อมูลในเครื่องยังอยู่ครบ ลองใหม่อีกครั้ง';
}

const p2 = (n) => String(n).padStart(2, '0');
// 'ซิงก์ล่าสุด 04/12/2026 14:05' in the device's local time, or a note when it never synced.
export function lastSyncedText(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 'ยังไม่เคยซิงก์ในเครื่องนี้';
  const d = new Date(ms);
  return `ซิงก์ล่าสุด ${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

const thaiDate = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '-');
function sideHtml(title, s) {
  const x = s || {};
  const nick = typeof x.nickname === 'string' && x.nickname !== '' ? x.nickname : '(ยังไม่ตั้งชื่อเล่น)';
  const num = (n) => (Number.isFinite(n) ? n : 0);
  return `<div class="side"><b>${esc(title)}</b><br>ชื่อเล่น: ${esc(nick)}<br>แต้มรวม: ${esc(String(num(x.points)))}<br>เล่นมาแล้ว: ${esc(String(num(x.days)))} วัน<br>เล่นล่าสุด: ${esc(thaiDate(x.lastDate))}</div>`;
}
// Both sides of a different-player conflict ({nickname, points, days, lastDate} from summarizeDoc). All text is escaped.
export function conflictSummaryHtml(local, cloud) {
  return `<div class="conflict-sum" data-summary>${sideHtml('ในเครื่องนี้', local)}${sideHtml('บนคลาวด์', cloud)}</div>`;
}

export const BAD_SETUP_LINK_TEXT = 'ลิงก์ตั้งค่าไม่ถูกต้องหรือถูกตัดท้าย ขอลิงก์ใหม่จากเจ้าของแอป หรือวางลิงก์ในตั้งค่า > เชื่อมบัญชี GitHub';
