import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendar, buildEvent, calendarFiles } from '../js/ics.js';
const row = { id: 'a1', starts_at: '2027-03-28T17:00:00.000Z', minutes: 75, focus: 'Beine', place: 'Studio; Nord, 1\\2', note: 'geheim\nzwei', status: 'confirmed', updated_at: '2027-01-02T03:04:05.678Z' };
const unfold = s => s.replace(/\r\n /g, '');

test('Kalender: nur bestätigte Termine, Pflichtfelder, UTC, Escaping', () => {
  const s = buildCalendar([row, { ...row, id: 'b', status: 'proposed' }, { ...row, id: 'c', status: 'cancelled' }, { ...row, id: 'd', starts_at: 'kaputt' }]), u = unfold(s);
  assert.equal(u.match(/BEGIN:VEVENT/g).length, 1);
  for (const l of ['VERSION:2.0', 'X-WR-CALNAME:Gym zu zweit', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H', 'UID:a1@bby', 'DTSTART:20270328T170000Z', 'DTEND:20270328T181500Z',
    'LAST-MODIFIED:20270102T030405Z', 'DTSTAMP:20270102T030405Z', 'SUMMARY:Gym: Beine', 'LOCATION:Studio\\; Nord\\, 1\\\\2', 'TRIGGER:-PT60M', 'STATUS:CONFIRMED']) assert.ok(u.split('\r\n').includes(l), l);
  assert.ok(!u.includes('geheim'), 'Notizen gehören nicht ins öffentliche Abo');
  assert.ok(!/[^\r]\n/.test(s) && s.endsWith('END:VCALENDAR\r\n'));
});
test('Zeilen sind höchstens 75 Oktette lang und bleiben gültiges UTF-8', () => {
  const place = 'Grüße aus Köln 🏋️ '.repeat(12).trim(), s = buildCalendar([{ ...row, place }]);
  for (const l of s.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
  assert.ok(unfold(s).includes('LOCATION:' + place));
});
test('SEQUENCE steigt mit jeder Änderung, gleiche Eingabe ergibt gleichen Text', () => {
  const seq = r => +unfold(buildCalendar([r])).match(/SEQUENCE:(\d+)/)[1];
  assert.ok(seq({ ...row, updated_at: '2027-01-02T03:04:07Z' }) > seq(row));
  assert.ok(seq(row) < 2 ** 31);
  assert.equal(buildCalendar([row]), buildCalendar([{ ...row }]));
});
test('Einzeltermin enthält die Notiz, leere Liste ist ein gültiger Kalender', () => {
  assert.ok(unfold(buildEvent(row)).includes('DESCRIPTION:geheim\\nzwei'));
  assert.ok(!buildCalendar([]).includes('VEVENT'));
  assert.throws(() => buildEvent({}), /Uhrzeit/);
});
test('Getrennte Abos: jede Person ihr Training, Gemeinsames nur einmal', () => {
  const f = calendarFiles([{ ...row, id: 'wir' }, { ...row, id: 'b1', owner: 'blue' }, { ...row, id: 'o1', owner: 'orange' }]);
  const ids = k => [...f[k].matchAll(/UID:(\w+)@/g)].map(m => m[1]).sort();
  assert.deepEqual(ids('gym.ics'), ['b1', 'o1', 'wir']); assert.deepEqual(ids('gym-blue.ics'), ['b1', 'wir']); assert.deepEqual(ids('gym-orange.ics'), ['o1', 'wir']);
  assert.deepEqual(ids('gym-nur-blue.ics'), ['b1']); assert.deepEqual(ids('gym-nur-orange.ics'), ['o1']);
  assert.ok(!f['gym-nur-blue.ics'].includes('VALARM') && f['gym-blue.ics'].includes('VALARM')); assert.ok(f['gym-blue.ics'].includes('Gym zu zweit: Beine'));
});
