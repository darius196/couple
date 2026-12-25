// Gym-Termine als iCalendar (RFC 5545). buildCalendar und buildEvent sind rein.
const te = new TextEncoder();
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
const stamp = d => new Date(d).toISOString().replace(/[-:]|\.\d+/g, '');
// Höchstens 75 Oktette je Zeile, ohne ein UTF-8-Zeichen zu zerschneiden
export function fold(line) {
  let out = '', n = 0;
  for (const c of line) { const b = te.encode(c).length; if (n + b > 75) { out += '\r\n '; n = 1; } out += c; n += b; }
  return out;
}
const ok = r => r && Number.isFinite(Date.parse(r.starts_at));
function event(r, { names, note, alarm = true, tag = '' } = {}) {
  const start = Date.parse(r.starts_at), mod = Date.parse(r.updated_at || r.created_at) || start;
  const people = Array.isArray(names) ? names : Object.values(names || {});
  const text = [people.length && `Mit ${people.join(' und ')}`, note && r.note].filter(Boolean).join('\n');
  return ['BEGIN:VEVENT', `UID:${esc(r.id)}@bby`, `DTSTAMP:${stamp(mod)}`, `LAST-MODIFIED:${stamp(mod)}`,
    `SEQUENCE:${Math.max(0, Math.floor(mod / 1000) - 1577836800)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + (Number(r.minutes) || 60) * 6e4)}`,
    `SUMMARY:${esc(`Gym${tag}${r.focus ? `: ${r.focus}` : ''}`)}`, r.place && `LOCATION:${esc(r.place)}`, text && `DESCRIPTION:${esc(text)}`,
    `STATUS:${r.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'}`, ...(alarm ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Gym in einer Stunde', 'TRIGGER:-PT60M', 'END:VALARM'] : []), 'END:VEVENT'].filter(Boolean);
}
const wrap = (head, body) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DUO//Gym zu zweit//DE', 'CALSCALE:GREGORIAN', ...head, ...body, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
export function buildCalendar(rows, { names, name = 'Gym zu zweit', alarm, tag = () => '' } = {}) {
  const list = rows.filter(r => ok(r) && r.status === 'confirmed').sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || (a.id < b.id ? -1 : 1));
  return wrap(['METHOD:PUBLISH', `NAME:${name}`, `X-WR-CALNAME:${name}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'], list.flatMap(r => event(r, { names, alarm, tag: tag(r) })));
}
// Alle Abos auf einmal. Ohne Namen, denn die Dateien liegen unverschlüsselt.
// gym-<tinte>: eigenes und gemeinsames Training. gym-nur-<tinte>: was die andere Person davon zusätzlich abonnieren kann, ohne Doppelte.
export function calendarFiles(rows) {
  const COLOR = { blue: ' Blau', orange: ' Rosé' }, out = { 'gym.ics': buildCalendar(rows, { tag: r => COLOR[r.owner] || '' }) };
  for (const m of ['blue', 'orange']) {
    out[`gym-${m}.ics`] = buildCalendar(rows.filter(r => !r.owner || r.owner === m), { name: 'Mein Gym', tag: r => r.owner ? '' : ' zu zweit' });
    out[`gym-nur-${m}.ics`] = buildCalendar(rows.filter(r => r.owner === m), { name: 'Gym Lieblingsmensch', alarm: false });
  }
  return out;
}
export function buildEvent(row) {
  if (!ok(row)) throw new Error('Dieser Termin hat keine Uhrzeit.');
  return wrap([], event(row, { note: true }));
}
// Teilt eine Datei über das Teilen-Menü oder lädt sie herunter
export async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file), a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
}
export const addToCalendar = async row => shareFile(new File([buildEvent(row)], 'gym.ics', { type: 'text/calendar' }));
