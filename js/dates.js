// Reine Datumshelfer. Tage sind 'YYYY-MM-DD' in Ortszeit.
const pad = n => String(n).padStart(2, '0');
export const toDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export const daysBetween = (a, b) => utc(b) - utc(a);
export const addDays = (s, n) => new Date((utc(s) + n) * 864e5).toISOString().slice(0, 10);
export function addMonths(s, n) { // 31.01. + 1 Monat = letzter Februartag, wie in Postgres
  const [y, m, d] = s.split('-').map(Number), t = y * 12 + m - 1 + n, yy = Math.floor(t / 12), mm = t % 12;
  return `${yy}-${pad(mm + 1)}-${pad(Math.min(d, new Date(yy, mm + 1, 0).getDate()))}`;
}
export function nextYearly(day, today = toDay()) {
  let n = Math.max(0, +today.slice(0, 4) - +day.slice(0, 4));
  let c = addMonths(day, n * 12);
  if (c < today) c = addMonths(day, (n + 1) * 12);
  return c;
}
const f = o => new Intl.DateTimeFormat('de-DE', o);
export const fmtDay = (s, o = { day: 'numeric', month: 'long', year: 'numeric' }) => f(o).format(fromDay(s));
export const fmtShort = s => fmtDay(s, { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = iso => f({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const fmtWhen = iso => `${fmtShort(toDay(new Date(iso)))}, ${fmtTime(iso)}`;
export const inDays = (day, today = toDay()) => {
  const n = daysBetween(today, day);
  return n === 0 ? 'heute' : n === 1 ? 'morgen' : n === -1 ? 'gestern' : n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
};
// Wert für <input type="datetime-local"> und zurück
export const toLocalInput = iso => { const d = new Date(iso); return `${toDay(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fromLocalInput = v => new Date(v).toISOString();
export const weekStart = (s = toDay()) => addDays(s, -((fromDay(s).getDay() + 6) % 7));
