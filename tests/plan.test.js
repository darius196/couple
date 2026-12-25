process.env.TZ = 'Europe/Berlin';
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardRatio, clampPos, crowded, defaultYear, diff, fitDeadline, freeSpot, overlap, tidy } from '../js/screens/board.js';
import { continueCheck, continueList, folderOf, groupNotes, headline, insertCheck, merge3, preview, togglePrefix, matches, parseLines, toggleLine } from '../js/screens/notes.js';
import { atLocal, clashes, isoWeek, monthCount, monthGrid, nextStatus, repeatStarts, weekDays } from '../js/screens/gym.js';
import { sortDates } from '../js/screens/datenight.js';
import { drawIdea, filterIdeas, IDEAS } from '../js/date-ideas.js';

test('Pinnwand: Jahr und Frist', () => {
  assert.equal(defaultYear('2026-09-30'), 2026); assert.equal(defaultYear('2026-10-01'), 2027);
  assert.equal(fitDeadline('2028-02-29', 2027), '2027-02-28'); assert.equal(fitDeadline('2026-06-14', null), null);
  assert.deepEqual(diff({ a: 1, b: null, c: 3 }, { a: 1, c: 2 }), { c: 3 });
});
test('Pinnwand: Zettel bleiben auf dem Brett', () => {
  for (const p of [{ x: 9, y: 9 }, { x: -1, y: -1 }, { x: null, y: undefined }, { x: NaN, y: 1 }]) {
    const c = clampPos(p, 1.85); assert.ok(c.x > 0 && c.x + .43 < 1 && c.y > 0 && c.y * 1.85 + .46 < 1.85);
  }
});
test('Pinnwand: neue Zettel finden freien Platz, Ordnen überlappt nie', () => {
  const list = [];
  for (let n = 1; n <= 14; n++) list.push(freeSpot(list, boardRatio(n)));
  for (let n = 1; n <= 4; n++) { const l = []; for (let i = 0; i < n; i++) l.push(freeSpot(l, boardRatio(n))); assert.equal(crowded(l, boardRatio(n)), false); }
  for (let n = 1; n <= 40; n++) { const r = boardRatio(n), t = tidy(n); t.forEach((a, i) => { assert.deepEqual(clampPos(a, r), a); t.forEach((b, j) => j > i && assert.ok(overlap(a, b, r) < .01, `${n}: ${i}/${j}`)); }); }
});
test('Notizen: Haken', () => {
  assert.equal(toggleLine('a\n[ ] b\n[x] c', 1), 'a\n[x] b\n[x] c'); assert.equal(toggleLine('[x] c', 0), '[ ] c'); assert.equal(toggleLine('a', 0), 'a'); assert.equal(toggleLine('a', 5), 'a');
  assert.deepEqual(parseLines('[X] hi')[0], { check: true, on: true, text: 'hi' });
  assert.deepEqual(insertCheck('', 0), { text: '[ ] ', pos: 4 }); assert.deepEqual(insertCheck('a\nb', 3), { text: 'a\n[ ] b', pos: 7 }); assert.equal(insertCheck('[ ] a', 5).text, '[ ] a\n[ ] ');
  assert.deepEqual(continueCheck('[ ] a', 5), { text: '[ ] a\n[ ] ', pos: 10 }); assert.deepEqual(continueCheck('[ ] a\n[ ] ', 10), { text: '[ ] a\n', pos: 6 });
  assert.equal(continueCheck('a', 1), null); assert.ok(matches({ title: 'Käse', body: 'im KÜHLSCHRANK' }, 'kühl käse'));
});
test('Notizen: gleichzeitig geschrieben', () => {
  assert.equal(merge3('a\nb\nc', 'A\nb\nc', 'a\nb\nC'), 'A\nb\nC'); assert.equal(merge3('a\nb', 'x\nb', 'y\nb'), null);
  assert.equal(merge3('a', 'a', 'b'), 'b'); assert.equal(merge3('a', 'b', 'a'), 'b'); assert.equal(merge3('a\nb\nc', 'a\nb\nc\nd', 'neu\na\nb\nc'), 'neu\na\nb\nc\nd');
  assert.equal(merge3('a', 'a\nb', 'a\nc'), null); assert.equal(merge3('', 'x', 'y'), null);
  assert.equal(merge3('a\nb', 'a\nb\nm', 'o\na\nb\nm'), 'o\na\nb\nm'); // gleiche Zeile nicht doppelt
  assert.equal(merge3('1\n2\n3\n4\n5', '1\nzwei\n3\n4\n5\n6', '0\n1\n2\n3\n5'), '0\n1\nzwei\n3\n5\n6');
});
test('Notizen: Format, Ordner, Gruppen', () => {
  assert.deepEqual(togglePrefix('a\nb', 3, '# '), { text: 'a\n# b', pos: 5 }); assert.deepEqual(togglePrefix('a\n# b', 5, '# '), { text: 'a\nb', pos: 3 }); assert.equal(togglePrefix('[ ] b', 5, '- ').text, '- b');
  assert.deepEqual(continueList('- a', 3), { text: '- a\n- ', pos: 6 }); assert.deepEqual(continueList('- a\n- ', 6), { text: '- a\n', pos: 4 });
  assert.equal(folderOf({ folder: 'weg' }, [{ id: 'f' }]), null); assert.equal(headline({ title: '', body: '\n# Hallo\nWelt' }), 'Hallo'); assert.equal(preview({ title: '', body: '# Hallo\n[ ] Welt' }), 'Welt');
  const n = (id, d, pinned) => ({ id, pinned, edited_at: atLocal(d, '12:00') });
  assert.deepEqual(groupNotes([n(1, '2026-12-25'), n(2, '2026-12-24'), n(3, '2026-12-20'), n(4, '2026-12-01'), n(5, '2026-10-01'), n(6, '2025-10-01'), n(7, '2025-01-01', true)], '2026-12-25').map(g => g[0]), ['Angeheftet', 'Heute', 'Gestern', 'Letzte 7 Tage', 'Letzte 30 Tage', 'Oktober', 'Oktober 2025']);
});
test('Gym: Wochen über Zeitumstellung und Jahreswechsel', () => {
  assert.equal(weekDays('2026-03-23')[6], '2026-03-29'); assert.equal(isoWeek('2027-01-01'), 53); assert.equal(isoWeek('2026-01-01'), 1); assert.equal(isoWeek('2026-12-25'), 52);
  const r = repeatStarts('2026-03-24', '18:00', 2); assert.equal(r[0], '2026-03-24T17:00:00.000Z'); assert.equal(r[1], '2026-03-31T16:00:00.000Z');
  const g = monthGrid('2026-02-10'); assert.equal(g[0][0], '2026-01-26'); assert.equal(g.at(-1)[6], '2026-03-01');
});
test('Gym: Überschneidung und Status', () => {
  const a = { id: 'a', starts_at: atLocal('2026-05-01', '18:00'), minutes: 60, status: 'confirmed', proposed_by: 'blue' };
  assert.equal(clashes([a], [atLocal('2026-05-01', '18:59')], 30).length, 1); assert.equal(clashes([a], [atLocal('2026-05-01', '19:00')], 30).length, 0);
  assert.equal(clashes([a], [a.starts_at], 30, 'a').length, 0); assert.equal(clashes([{ ...a, status: 'declined' }], [a.starts_at], 30).length, 0);
  assert.deepEqual(nextStatus(a, a, 'orange'), {}); assert.deepEqual(nextStatus(a, { ...a, minutes: 90 }, 'orange'), { status: 'proposed', proposed_by: 'orange' }); assert.deepEqual(nextStatus(a, { ...a, minutes: 90 }, 'orange', true), { status: 'confirmed' });
  assert.deepEqual(monthCount([a], '2026-05', Date.parse('2026-05-01T17:00:00Z')), { been: 1, ahead: 0 });
});
test('Gym: getrennt nach Person', () => {
  const a = { id: 'a', starts_at: atLocal('2026-05-01', '18:00'), minutes: 60, status: 'confirmed', proposed_by: 'blue', owner: 'blue' };
  assert.equal(clashes([a], [a.starts_at], 30, null, 'orange').length, 0); assert.equal(clashes([a], [a.starts_at], 30, null, null).length, 1); assert.equal(clashes([{ ...a, owner: null }], [a.starts_at], 30, null, 'orange').length, 1);
  assert.deepEqual(nextStatus(a, { ...a, minutes: 90 }, 'blue'), { status: 'confirmed' }); // eigenes Training braucht keine Zusage
  assert.deepEqual(nextStatus(a, { ...a, owner: null }, 'blue'), { status: 'proposed', proposed_by: 'blue' });
  assert.deepEqual(nextStatus(a, { ...a, minutes: 90 }, 'orange'), { status: 'proposed', proposed_by: 'orange' });
});
test('Dates: Ideen', () => {
  assert.ok(IDEAS.length >= 60); assert.equal(new Set(IDEAS.map(i => i.title)).size, IDEAS.length);
  for (const w of ['zuhause', 'draussen', 'unterwegs']) assert.ok(filterIdeas(w, true).length >= 5);
  const pool = filterIdeas('draussen'), seen = []; for (let i = 0; i < pool.length; i++) seen.push(drawIdea(pool, seen).title); assert.equal(new Set(seen).size, pool.length);
  assert.notEqual(drawIdea(pool, seen).title, seen.at(-1)); assert.equal(drawIdea([]), null); assert.equal(drawIdea([pool[0]], [pool[0].title]), pool[0]);
  assert.deepEqual(sortDates([{ id: 1, status: 'planned', at: null }, { id: 2, status: 'planned', at: '2026-01-01' }]).planned.map(d => d.id), [2, 1]);
});
