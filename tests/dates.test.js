import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, daysBetween, fromDay, fromLocalInput, inDays, nextYearly, toDay, toLocalInput, weekStart } from '../js/dates.js';
import { milestones, milestoneState } from '../js/milestones.js';
import { QUESTIONS, questionFor, withName } from '../js/questions.js';
const label = (start, day) => milestones(start, day).find(m => m.day === day)?.label;

test('Tage zählen über Schalttag, Jahreswechsel und Zeitumstellung', () => {
  assert.equal(daysBetween('2024-02-28', '2024-03-01'), 2);
  assert.equal(daysBetween('2025-02-28', '2025-03-01'), 1);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2);
  assert.equal(addDays('2026-10-24', 2), '2026-10-26');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
});
test('Monate rechnen am Monatsende', () => {
  assert.equal(addMonths('2025-01-31', 1), '2025-02-28');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2025-10-31', 1), '2025-11-30');
  assert.equal(addMonths('2025-12-15', 1), '2026-01-15');
  assert.equal(addMonths('2025-11-30', 3), '2026-02-28');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
  assert.equal(addMonths('2024-02-29', 48), '2028-02-29');
  assert.equal(addMonths('2026-01-31', -2), '2025-11-30');
});
test('jährliche Termine', () => {
  assert.equal(nextYearly('1998-05-04', '2026-05-04'), '2026-05-04');
  assert.equal(nextYearly('1998-05-04', '2026-05-05'), '2027-05-04');
  assert.equal(nextYearly('2024-02-29', '2026-03-01'), '2027-02-28');
  assert.equal(nextYearly('2024-02-29', '2027-03-01'), '2028-02-29');
  assert.equal(nextYearly('2025-01-01', '2026-12-31'), '2027-01-01');
  assert.equal(nextYearly('2030-06-01', '2026-01-01'), '2030-06-01');
});
test('Wochenanfang ist Montag, auch über das Jahr hinweg', () => {
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
  assert.equal(weekStart('2026-12-28'), '2026-12-28');
  assert.equal(weekStart('2027-01-03'), '2026-12-28');
});
test('Wörter für Abstände und Eingabefelder', () => {
  assert.equal(inDays('2027-01-01', '2026-12-31'), 'morgen');
  assert.equal(inDays('2026-12-31', '2027-01-01'), 'gestern');
  assert.equal(inDays('2027-01-02', '2026-12-31'), 'in 2 Tagen');
  assert.equal(toDay(fromDay('2028-02-29')), '2028-02-29');
  assert.equal(toLocalInput(fromLocalInput('2026-07-01T08:05')), '2026-07-01T08:05');
});
test('Meilensteine', () => {
  assert.equal(label('2026-01-15', '2027-01-15'), '1 Jahr');
  assert.equal(label('2024-02-29', '2025-02-28'), '1 Jahr');
  assert.equal(label('2024-02-29', '2028-02-29'), '4 Jahre');
  assert.equal(label('2026-01-01', '2026-04-11'), '100 Tage');
  assert.equal(label('2026-01-16', addDays('2026-01-16', 350)), '50 Wochen');
  assert.equal(label('2026-01-31', '2026-02-28'), '1 Monat');
  const days = milestones('2020-02-29', '2090-01-01').map(m => m.day);
  assert.equal(new Set(days).size, days.length);
  assert.deepEqual(days, [...days].sort());
});
test('Stand der Meilensteine', () => {
  const s = milestoneState('2025-12-31', '2026-12-31');
  assert.equal(s.today.label, '1 Jahr');
  assert.equal(s.reached[0].label, '1 Jahr');
  assert.ok(s.next.day > '2026-12-31');
  assert.equal(milestoneState('2026-05-01', '2026-05-01').today, null);
  assert.deepEqual(milestoneState('2027-05-01', '2026-05-01').reached, []);
  for (let d = '2000-02-29'; d < '2060-01-01'; d = addDays(d, 97)) assert.ok(milestoneState('2000-02-29', d).next, d);
});
test('Fragen: genug, keine doppelt, keine Wiederholung in einer Runde', () => {
  assert.ok(QUESTIONS.length >= 200);
  assert.equal(new Set(QUESTIONS).size, QUESTIONS.length);
  assert.ok(QUESTIONS.every(q => q.trim() === q && /[?]$/.test(q)));
  for (const start of ['2026-12-27', '2028-02-01']) {
    const round = QUESTIONS.map((_, i) => questionFor(addDays(start, i)));
    assert.equal(new Set(round).size, QUESTIONS.length);
    assert.equal(questionFor(addDays(start, QUESTIONS.length)), round[0]);
  }
  assert.equal(QUESTIONS.length, 411);
  for (const d of ['2026-12-25', '2026-12-26']) assert.equal(questionFor(d), QUESTIONS[(Date.parse(d) / 864e5 * 83) % 211]); // alter Plan bleibt
  assert.equal(withName('Was mag {x}?', 'Jo'), 'Was mag Jo?');
});
