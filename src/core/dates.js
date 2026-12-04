// Local-calendar date strings (YYYY-MM-DD). Never uses toISOString (UTC).
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export function todayLocal(now = new Date()) {
  return fmt(now);
}

export function addDays(date, n) {
  const d = parse(date);
  d.setDate(d.getDate() + n);
  return fmt(d);
}

export function weekStart(date) {
  const d = parse(date);
  const sinceMonday = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - sinceMonday);
  return fmt(d);
}

export function compareDates(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
