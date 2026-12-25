import test from 'node:test';
import assert from 'node:assert/strict';
import { createGithub } from '../js/backend-github.js';
import { fakeGithub, fakeStorage } from './fake-github.js';
import { KNOWN, PHRASES, grade, plan } from '../js/romanian.js';
const T0 = '2026-12-26', until = async f => { for (let i = 0; i < 400; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 8)); } assert.fail('Zeit abgelaufen'); };

test('Sätze: Kennungen eindeutig, Komma-Diakritika, alles übersetzt', () => {
  assert.equal(new Set(PHRASES.map(p => p.id)).size, PHRASES.length);
  assert.equal(new Set(PHRASES.map(p => p.ro)).size, PHRASES.length);
  for (const p of PHRASES) { assert.ok(p.ro && p.de, p.id); assert.doesNotMatch(p.ro + p.hint, /[şţŞŢ]/); }
});
test('Abstände wachsen, Fehler kommt sofort wieder, sitzt nach einigen Wochen', () => {
  let c = grade(undefined, 2, T0); assert.equal(c.ivl, 1); assert.equal(c.due, '2026-12-27');
  const seen = [c.ivl]; for (let i = 0; i < 4; i++) { c = grade(c, 2, c.due); assert.ok(c.ivl > seen.at(-1)); seen.push(c.ivl); }
  assert.ok(c.ivl >= KNOWN);
  const f = grade(c, 0, c.due); assert.equal(f.due, c.due); assert.equal(f.ivl, 0); assert.equal(f.lapses, 1); assert.ok(f.ease < c.ease); assert.equal(grade(f, 2, f.due).ivl, 1);
  for (let g = 0; g < 4; g++) for (let k = c, i = 0; i < 40; i++) { k = grade(k, g, k.due); assert.ok(k.ivl <= 180 && k.ease >= 1.3 && Number.isInteger(k.ivl)); }
  assert.ok(grade(c, 1, T0).ivl < grade(c, 2, T0).ivl && grade(c, 2, T0).ivl < grade(c, 3, T0).ivl);
});
test('Tagesplan: Korrigiertes zuerst, fünf neue am Tag, bei Rückstand keine neuen', () => {
  const ph = Array.from({ length: 80 }, (_, i) => ({ id: 'p' + i })), card = (i, due, first = '2026-12-01') => ({ id: 'p' + i, due, first });
  const a = plan({ phrases: ph, cards: [card(0, '2026-12-20'), card(1, '2027-01-20'), card(2, T0, T0)], redo: new Set(['p1']), today: T0 });
  assert.deepEqual(a.due.map(p => p.id), ['p1', 'p0', 'p2']); assert.deepEqual(a.fresh.map(p => p.id), ['p3', 'p4', 'p5', 'p6']);
  const b = plan({ phrases: ph, cards: ph.slice(0, 40).map((_, i) => card(i, T0)), today: T0 }); assert.equal(b.due.length, 30); assert.equal(b.fresh.length, 0);
});
test('Aufnahmen: verschlüsselt auf eigenem Branch, Partner hört sie, Datenbaum bleibt unberührt', async () => {
  const gh = fakeGithub(), mk = () => createGithub({ fetch: gh.fetch, storage: fakeStorage(), events: new EventTarget(), visible: () => true, times: { push: 5, poll: 15, cal: 20, retry: 3 } });
  const keys = await mk().setup({ token: 'github_pat_eins', repo: 'darius/bby-data', names: { blue: 'A', orange: 'B' }, start_date: null, me: 'blue' });
  const a = mk(), b = mk(); await a.signIn(keys.orange); await b.signIn(keys.blue); await a.session(); await b.session(); const stopA = a.subscribe({ change() {}, resync() {} }), stop = b.subscribe({ change() {}, resync() {} });
  const raw = crypto.getRandomValues(new Uint8Array(50000)); raw.set(new TextEncoder().encode('GEHEIMER-TON'), 100);
  const id = await a.putAudio(new Blob([raw], { type: 'audio/mp4' })); assert.match(id, /^orange\//);
  const row = await a.insert('ro_takes', { kind: 'satz', phrase: '1.1', audio: id }); await until(async () => (await b.list('ro_takes')).length === 1);
  const got = await b.getAudio(id); assert.equal(got.type, 'audio/mp4'); assert.deepEqual(new Uint8Array(await got.arrayBuffer()), raw);
  const files = gh.branches.get('audio'); assert.equal(files.size, 1); assert.ok(!Buffer.from([...files.values()][0]).includes('GEHEIMER-TON')); assert.ok(![...gh.files.keys()].some(k => k.startsWith('a/')));
  await b.update('ro_takes', row.id, { verdict: 'fast', reply_audio: await b.putAudio(new Blob(['x'.repeat(900)], { type: 'audio/webm' })) });
  await until(async () => (await a.list('ro_takes'))[0].verdict === 'fast'); assert.equal((await a.getAudio((await a.list('ro_takes'))[0].reply_audio)).size, 900);
  // Vertauschte Dateien fallen auf, fremde Kennungen kommen nicht in die Adresse
  const [p1, p2] = files.keys(); files.set(p1, files.get(p2)); const c = mk(); await c.signIn(keys.blue); await assert.rejects(c.getAudio(id), /beschädigt/);
  await assert.rejects(c.getAudio('../../x'), /gibt es nicht/); stop(); stopA();
});
