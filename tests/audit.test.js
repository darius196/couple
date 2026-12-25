// Unabhängige Prüfung: Fehlerfälle, in denen Daten verloren gehen oder der Abgleich hängen bleiben könnte
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGithub } from '../js/backend-github.js';
import { buildCalendar } from '../js/ics.js';
import { parseKey, seal, unseal } from '../js/crypto.js';
import { fakeGithub, fakeStorage } from './fake-github.js';
const sleep = ms => new Promise(r => setTimeout(r, ms)), T = 'github_pat_eins', times = { push: 5, poll: 15, cal: 20, retry: 3 };
const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { if (await f()) return; if (Date.now() > end) assert.fail('Zeit abgelaufen: ' + f); await sleep(8); } };
const open = [];
test.afterEach(() => { for (const f of open.splice(0)) f(); });
const args = { token: T, repo: 'darius/bby-data', names: { blue: 'A', orange: 'B' }, start_date: '2025-02-01', me: 'blue' };
async function couple() {
  const gh = fakeGithub(), mk = (x = {}) => createGithub({ fetch: gh.fetch, storage: fakeStorage(), events: new EventTarget(), visible: () => true, times, ...x });
  const setupStore = fakeStorage(), keys = await mk({ storage: setupStore }).setup(args);
  const live = b => { open.push(b.subscribe({ change() {}, resync() {} })); return b; };
  const join = async (who, x) => { const b = mk(x); await b.signIn(keys[who]); return live(b); };
  const remote = async name => unseal(parseKey(keys.blue).k, 'd/' + name, new Uint8Array(gh.blobs.get(gh.files.get('d/' + name))));
  return { gh, mk, keys, live, join, remote, setupStore };
}
const sent = b => until(() => b.status().pending === 0);

test('Neues Gerät: Datei nicht ladbar, dann schreiben: nie mit weniger überschreiben', async () => {
  const { gh, join, mk, keys, live, remote } = await couple(), a = await join('blue');
  for (let i = 0; i < 5; i++) await a.insert('notes', { title: 'N' + i }); await sent(a); open.splice(0).forEach(f => f());
  const sha = gh.files.get('d/blue/notes'), blob = gh.blobs.get(sha), storage = fakeStorage();
  gh.blobs.delete(sha); const b = mk({ storage }); await assert.rejects(b.signIn(keys.blue)); assert.equal(storage.getItem('bby-key'), null); // Teilstand wird nicht angenommen
  gh.blobs.set(sha, Buffer.from(blob).fill(7, 20, 25)); await b.signIn(keys.blue); live(b); // verfälscht
  await until(() => /entschlüsseln/.test(b.status().error)); await b.insert('notes', { title: 'neu' }); await sleep(80); assert.equal(gh.files.get('d/blue/notes'), sha);
  gh.blobs.set(sha, blob); await b.signIn(keys.blue); live(b); await sent(b);
  assert.deepEqual(Object.values(await remote('blue/notes')).map(e => e.r.title).sort(), ['N0', 'N1', 'N2', 'N3', 'N4', 'neu']);
});
test('Konflikt und danach Ladefehler: kein PUT, der fremde Zeilen verliert', async () => {
  const { gh, join, remote } = await couple(), a = await join('blue'), b = await join('blue');
  await a.insert('notes', { title: 'eins' }); await sent(a); await until(async () => (await b.list('notes')).length === 1);
  let n = 0; gh.hook = e => { if (e.m === 'GET' && e.url.includes('/git/blobs/') && n++ < 3) throw new TypeError('weg'); };
  await Promise.all([a.insert('notes', { title: 'zwei' }), b.insert('notes', { title: 'drei' })]);
  await until(async () => !a.status().pending && !b.status().pending && Object.keys(await remote('blue/notes')).length === 3);
});
test('Veralteter Baum und alte Dateien überschreiben nichts', async () => {
  const { gh, join, remote } = await couple(), a = await join('blue');
  await a.insert('notes', { title: 'eins' }); await sent(a); const alt = gh.files.get('d/blue/notes');
  await a.insert('notes', { title: 'zwei' }); await sent(a); gh.files.set('d/blue/notes', alt); await sleep(50);
  assert.equal((await a.list('notes')).length, 2); await a.insert('notes', { title: 'drei' }); await sent(a);
  assert.equal(Object.keys(await remote('blue/notes')).length, 3);
});
test('Beschädigte Datei wird repariert (alter Stand zurück): Senden geht ohne Neustart weiter', async () => {
  const { gh, join, remote } = await couple(), a = await join('blue');
  await a.insert('notes', { title: 'eins' }); await sent(a); const gut = gh.files.get('d/blue/notes');
  gh.blobs.set('feed', Buffer.from('kaputt, wirklich kaputt, ganz sicher')); gh.files.set('d/blue/notes', 'feed');
  await until(() => /entschlüsseln/.test(a.status().error)); await a.insert('notes', { title: 'zwei' });
  gh.files.set('d/blue/notes', gut); await sent(a); await until(() => a.status().error === null); assert.equal(Object.keys(await remote('blue/notes')).length, 2);
});
test('Datei im Repo gelöscht: nächste Änderung legt sie vollständig neu an, auch wenn GitHub die alte sha mit 404 ablehnt', async () => {
  const { gh, join, remote } = await couple(), a = await join('blue');
  await a.insert('notes', { title: 'eins' }); await sent(a); gh.files.delete('d/blue/notes'); await sleep(50);
  gh.hook = e => { if (e.m === 'PUT' && !gh.files.has('d/blue/notes') && JSON.parse(e.body).sha) gh.failNext = { m: 'PUT', status: 404 }; };
  await a.insert('notes', { title: 'zwei' }); await sent(a); assert.equal(Object.keys(await remote('blue/notes')).length, 2);
});
test('Token darf nur noch lesen: Änderungen des anderen kommen trotzdem an', async () => {
  const { gh, mk, keys, live, join } = await couple(), a = await join('blue'), c = await join('orange');
  gh.hook = e => { if (e.m === 'PUT' && e.url.includes('/blue/')) gh.failNext = { m: 'PUT', status: 403, message: 'Resource not accessible' }; };
  await a.insert('notes', { title: 'hängt' }); await until(() => /nicht in das Repo schreiben/.test(a.status().error));
  await c.insert('goals', { title: 'da' }); await until(async () => (await a.list('goals')).length === 1); assert.equal(a.status().pending, 1); void [mk, keys, live];
});
test('Nach 401 kurz offline: der Abgleich läuft danach weiter', async () => {
  const { gh, join, live } = await couple(), a = await join('blue'), tok = gh.tokens.get(T); let auth = 0; a.onAuth(() => auth++);
  gh.tokens.delete(T); await until(() => auth); gh.offline = true; open.splice(0).forEach(f => f());
  assert.equal(await a.session(), 'blue'); live(a); gh.offline = false; gh.tokens.set(T, tok);
  await a.insert('notes', { title: 'x' }); await sent(a); assert.equal(a.status().error, null);
});
test('Antwort bricht beim Lesen ab: verständliche Meldung, nichts verloren', async () => {
  const gh = fakeGithub(); let cut = false;
  const fetch = async (u, o) => { const r = await gh.fetch(u, o); return cut ? new Response(new ReadableStream({ start(c) { c.error(new TypeError('network error')); } }), { status: r.status }) : r; };
  const b = createGithub({ fetch, storage: fakeStorage(), events: new EventTarget(), visible: () => true, times }), keys = await b.setup(args);
  cut = true; await assert.rejects(b.signIn(keys.blue), /Keine Verbindung/); cut = false; await b.signIn(keys.blue); open.push(b.subscribe({ change() {}, resync() {} }));
  cut = true; await b.insert('notes', { title: 'x' }); await until(() => b.status().online === false); assert.equal(b.status().error, null); cut = false; await sent(b);
});
test('Alte Einrichtung noch einmal durchlaufen überschreibt keine benutzten Daten', async () => {
  const { mk, join, setupStore, remote } = await couple(), a = await join('blue');
  await a.insert('notes', { title: 'x' }); await a.update('couple', 1, { start_date: '2020-01-01' }); await sent(a);
  await assert.rejects(mk({ storage: setupStore }).setup({ ...args, start_date: null }), /schon DUO-Daten/);
  assert.equal((await remote('blue/couple'))[1].r.start_date, '2020-01-01');
});
test('Kalender: abgesagter Termin des anderen bleibt nicht im Abo hängen', async () => {
  const { gh, join } = await couple(), skew = { ms: 0 }, a = await join('blue', { now: () => Date.now() + skew.ms }), c = await join('orange', { now: () => Date.now() + skew.ms }); await a.enableCalendar();
  const text = () => gh.gists.get('gist0').files['gym.ics'].content, g = focus => ({ starts_at: '2027-01-05T17:00:00Z', minutes: 60, focus, status: 'confirmed' });
  await until(async () => (await c.list('couple'))[0].gist_id);
  await a.insert('gym', g('Rücken')); await until(() => text().includes('Rücken')); await until(async () => (await c.list('gym')).length === 1);
  skew.ms = 9e4; const b = await c.insert('gym', g('Beine')); await until(() => text().includes('Beine')); await until(async () => (await a.list('gym')).length === 2);
  skew.ms = 18e4; await a.remove('gym', b.id); await until(() => !text().includes('Beine')); assert.ok(text().includes('Rücken'));
});
test('Kalender verträgt unlesbare Zeitstempel', () => {
  assert.match(buildCalendar([{ id: 'a', starts_at: '2027-01-05T17:00:00Z', status: 'confirmed', updated_at: 'kaputt' }]), /DTSTAMP:20270105T170000Z/);
});
test('Abmelden löscht alles, auch wenn noch eine Anfrage läuft', async () => {
  const { gh, join } = await couple(), storage = fakeStorage(), a = await join('blue', { storage });
  gh.hook = () => sleep(30); await a.insert('notes', { title: 'x' }); await sleep(15); await a.signOut(); await sleep(120); assert.equal(storage.map.size, 0); void seal;
});
