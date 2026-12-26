// A day is the phone's local calendar day, written "YYYY-MM-DD".
const format = (y, m, d) =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export function localDate(ms) {
  const d = new Date(ms);
  return format(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

// Counts calendar days. Worked out in UTC, where every day is 24 hours, so
// clock changes cannot skip or repeat a date.
export function addDays(date, n) {
  const [y, m, day] = date.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day + n));
  return format(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
