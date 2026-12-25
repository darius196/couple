import test from 'node:test';
import assert from 'node:assert/strict';
import { createGithub, pick } from '../js/backend-github.js';
import { createStore } from '../js/store.js';
import { fromB64u, parseKey, seal, toB64u, unseal, newDataKey } from '../js/crypto.js';
import { toDay } from '../js/dates.js';
import { fakeGithub, fakeStorage } from './fake-github.js';
const sleep = ms => new Promise(r => setTimeout(r, ms)), T = 'github_pat_eins', DAY = toDay();
const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { if (await f()) return; if (Date.now() > end) assert.fail('Zeit abgelaufen: ' + f); await sleep(8); } };
const times = { push: 5, poll: 15, cal: 20, retry: 3 };
const open = [];
test.afterEach(() => { for (const f of open.splice(0)) f(); });

async function couple(o) {
  const gh = fakeGithub(o), mk = (extra = {}) => createGithub({ fetch: gh.fetch, storage: fakeStorage(), events: new EventTarget(), visible: () => true, times, ...extra });
  const keys = await mk().setup({ token: T, repo: 'darius/bby-data', names: { blue: 'Darius', orange: 'Lena' }, start_date: '2025-02-01', me: 'blue' });
  const join = async (who, extra) => {
    const b = mk(extra); if (who) await b.signIn(keys[who]);
    const id = await b.session(), store = createStore(b, id), events = [];
    open.push(b.subscribe({ change: (...e) => events.push(e), resync: () => events.push(['resync']) }));
    open.push(await store.start());
    return { b, store, events };
  };
  return { gh, mk, keys, join };
}

test('Schlüssel: Rundreise, Zeilenumbrüche egal, Unsinn wird ohne Echo abgelehnt', async () => {
  const { keys } = await couple();
  assert.deepEqual({ ...parseKey(keys.blue), m: 0 }, { ...parseKey(keys.orange), m: 0 });
  assert.equal(parseKey(` ${keys.blue.slice(0, 20)}\n${keys.blue.slice(20)} `).m, 'blue');
  for (const bad of ['', 'bby1.', keys.blue.slice(0, -9), 'x' + keys.blue]) assert.throws(() => parseKey(bad), e => /DUO-Schlüssel/.test(e.message) && !e.message.includes(T));
});
test('Verschlüsselung ist an den Dateipfad gebunden, auch große Inhalte', async () => {
  const k = newDataKey(), big = { a: Array.from({ length: 60000 }, () => Math.random()) }, c = await seal(k, 'd/blue/notes', big);
  assert.deepEqual(await unseal(k, 'd/blue/notes', c), big);
  await assert.rejects(unseal(k, 'd/orange/notes', c)); await assert.rejects(unseal(newDataKey(), 'd/blue/notes', c));
  assert.deepEqual(fromB64u(toB64u(new Uint8Array([255, 254, 0]))), new Uint8Array([255, 254, 0]));
});
test('Mischen ist unabhängig von Reihenfolge', () => {
  const a = { t: 5, r: { x: 1 }, p: 1 }, b = { t: 5, r: { x: 1 } }, c = { t: 5, r: { x: 2 } }, d = { t: 6, r: null };
  assert.equal(pick(a, b), b); assert.equal(pick(b, a), b); assert.deepEqual(pick(b, c), pick(c, b)); assert.equal(pick(c, d), d);
});

test('Einrichtung: weist öffentliches Repo, falsches Token, klassisches Token, fremde Daten ab', async () => {
  const pub = fakeGithub({ isPrivate: false }), args = { token: T, repo: 'https://github.com/darius/bby-data', names: { blue: 'A', orange: 'B' }, start_date: null, me: 'orange' };
  const mk = g => createGithub({ fetch: g.fetch, storage: fakeStorage(), times });
  await assert.rejects(mk(pub).setup(args), /öffentlich/); assert.equal(pub.files.size, 0);
  const g = fakeGithub();
  await assert.rejects(mk(g).setup({ ...args, token: 'github_pat_falsch' }), /kennt dieses Token nicht/);
  await assert.rejects(mk(g).setup({ ...args, token: 'ghp_1234567890abc' }), /klassisches/);
  await assert.rejects(mk(g).setup({ ...args, repo: 'darius/anders' }), /nicht erreichbar/);
  await assert.rejects(mk(g).setup({ ...args, repo: 'quatsch' }), /Form/);
  g.tokens.set('github_pat_lesen', { write: false }); await assert.rejects(mk(g).setup({ ...args, token: 'github_pat_lesen' }), /nicht in das Repo schreiben/);
  await mk(g).setup(args); assert.deepEqual([...g.files.keys()].sort(), ['d/orange/couple', 'd/orange/members']);
  await assert.rejects(mk(g).setup(args), /schon DUO-Daten/);
});
test('Einrichtung, die in der Mitte abbricht, lässt sich mit denselben Schlüsseln fortsetzen', async () => {
  const g = fakeGithub(), storage = fakeStorage(), b = createGithub({ fetch: g.fetch, storage, times }), args = { token: T, repo: 'darius/bby-data', names: { blue: 'A', orange: 'B' }, me: 'blue' };
  let n = 0; g.hook = e => { if (e.m === 'PUT' && ++n === 2) throw new TypeError('weg'); };
  await assert.rejects(b.setup(args), /Verbindung/); assert.equal(g.files.size, 1); g.hook = null;
  const saved = b.openSetup(), keys = await b.setup(args);
  assert.equal(keys.blue, saved.blue); assert.equal(await b.signIn(keys.blue), 'blue'); assert.equal(b.openSetup(), null);
});

test('Zwei Personen: Änderungen kommen beim anderen an, nie doppelt bei einem selbst', async () => {
  const { join } = await couple(), a = await join('blue'), c = await join('orange');
  assert.equal(a.store.me.name, 'Darius'); assert.equal(a.store.partner.name, 'Lena'); assert.equal(c.store.couple.start_date, '2025-02-01');
  const n = await a.store.insert('notes', { title: 'Einkauf', body: '[ ] Milch', pinned: false });
  await until(() => c.store.rows('notes').length); assert.equal(c.store.rows('notes')[0].created_by, 'blue');
  await c.store.update('notes', n.id, { body: '[x] Milch' });
  await until(() => a.store.rows('notes')[0].body === '[x] Milch'); assert.equal(a.store.rows('notes')[0].title, 'Einkauf');
  assert.equal(a.events.filter(e => e[0] === 'notes').length, 1);
  await a.store.remove('notes', n.id); await until(() => !c.store.rows('notes').length);
  await assert.rejects(c.store.update('notes', n.id, { body: 'x' }), /nicht mehr/);
  await until(() => a.b.status().pending === 0 && c.b.status().pending === 0);
});
test('Gleichzeitig ändern und löschen: beide Seiten landen beim selben Stand', async () => {
  const { gh, join } = await couple(), a = await join('blue'), c = await join('orange');
  const ns = []; for (let i = 0; i < 12; i++) ns.push(await a.store.insert('goals', { title: 'Z' + i, progress: 0 }));
  await until(() => c.store.rows('goals').length === 12);
  gh.offline = true; await sleep(30); // logische Uhr (12 Einträge in einer ms) von der echten einholen lassen
  for (const [i, n] of ns.entries()) { const [x, y] = i % 2 ? [a, c] : [c, a]; await x.store.update('goals', n.id, { progress: 10 + i }); await sleep(4); if (i % 3) await y.store.update('goals', n.id, { progress: 50 + i }); else await y.store.remove('goals', n.id); await sleep(4); }
  await until(() => !a.b.status().online); assert.ok(a.b.status().pending > 0);
  gh.offline = false;
  const snap = s => JSON.stringify(s.store.rows('goals').sort((p, q) => p.id < q.id ? -1 : 1));
  await until(() => !a.b.status().pending && !c.b.status().pending && snap(a) === snap(c)); await sleep(60);
  assert.equal(snap(a), snap(c)); assert.equal(a.store.rows('goals').length, 8);
});
test('Zwei Geräte derselben Person schreiben gleichzeitig: 409 wird gemischt, nichts geht verloren', async () => {
  const { gh, join } = await couple({ latency: 6 }), a = await join('blue'), a2 = await join('blue'), c = await join('orange');
  await Promise.all(Array.from({ length: 20 }, async (_, i) => { await sleep(i * 4); await (i % 2 ? a : a2).store.insert('notes', { title: 'N' + i, body: '' }); }));
  await until(() => [a, a2, c].every(x => x.store.rows('notes').length === 20 && !x.b.status().pending), 8000);
  assert.ok(gh.log.some(e => e.m === 'PUT' && [409, 422].includes(e.status)), 'es gab Konflikte');
});
test('Antwort des PUT geht verloren: kein Verlust, kein Dauerkonflikt', async () => {
  const { gh, join } = await couple(), a = await join('blue');
  gh.loseNext = true; await a.store.insert('notes', { title: 'eins' });
  await until(() => !a.b.status().pending); assert.equal(a.store.rows('notes').length, 1);
});
test('Uhr geht nach: die spätere Änderung gewinnt trotzdem', async () => {
  const { join } = await couple(), a = await join('blue', { now: () => Date.now() + 864e5 }), c = await join('orange');
  const n = await a.store.insert('notes', { title: 'alt' }); await until(() => c.store.rows('notes').length);
  await c.store.update('notes', n.id, { title: 'neu' }); await until(() => a.store.rows('notes')[0].title === 'neu');
});

test('Tagesfrage: Antwort des anderen bleibt verdeckt, bis ich geantwortet habe', async () => {
  const { join } = await couple(), a = await join('blue'), c = await join('orange');
  await a.store.upsert('answers', { day: DAY, member: 'blue', body: 'geheime Antwort' });
  await until(() => c.store.rows('answer_marks').length === 1);
  assert.deepEqual(c.store.rows('answer_marks')[0], { day: DAY, member: 'blue' });
  assert.equal(c.store.rows('answers').length, 0); assert.ok(!JSON.stringify([c.events, await c.b.exportData()]).includes('geheime'));
  await c.store.upsert('answers', { day: DAY, member: 'orange', body: 'meine' });
  assert.equal(c.store.rows('answers').length, 2); await until(() => a.store.rows('answers').length === 2);
});
test('Briefe: Text nur über openLetter, versiegelt bis zum Datum', async () => {
  const { join } = await couple(), a = await join('blue'), c = await join('orange');
  const zu = await a.store.createLetter({ title: 'Später', body: 'streng geheim', open_at: new Date(Date.now() + 1e6).toISOString() });
  const auf = await a.store.createLetter({ title: 'Jetzt', body: 'hallo du', hint: 'du magst' });
  await until(() => c.store.rows('letters').length === 2);
  assert.ok(!JSON.stringify([c.events, c.store.rows('letters'), await c.b.exportData()]).match(/geheim|hallo du/));
  await assert.rejects(c.store.openLetter(zu.id), /versiegelt/); await assert.rejects(c.store.letterBody(zu.id), /versiegelt/); await assert.rejects(a.store.openLetter(auf.id), /nicht für dich/);
  await assert.rejects(c.b.list('letter_bodies')); assert.equal(await a.store.letterBody(zu.id), 'streng geheim');
  assert.equal(await c.store.openLetter(auf.id), 'hallo du'); await until(() => a.store.rows('letters').find(l => l.id === auf.id).opened_at);
});

test('Nichts Lesbares und kein Schlüssel verlässt das Gerät', async () => {
  const { gh, keys, join } = await couple(), a = await join('blue');
  await a.store.insert('notes', { title: 'Marzipan', body: 'Zimtstern' }); await a.store.createLetter({ title: 'Lakritz', body: 'Nougat' });
  await until(() => !a.b.status().pending);
  const k = parseKey(keys.blue).k, raw = Buffer.from(k, 'base64url'), all = gh.log.map(e => e.url + e.body).join('\n');
  const bytes = Buffer.concat([...gh.blobs.values()]);
  for (const s of ['Marzipan', 'Zimtstern', 'Lakritz', 'Nougat', 'Darius', 'Lena', '2025-02-01', T, k, raw.toString('base64'), raw.toString('hex'), keys.blue, keys.orange]) { assert.ok(!all.includes(s), s); assert.ok(!bytes.includes(s), s); }
  assert.ok(!bytes.includes(raw));
});
test('Ruhe kostet nichts: ohne Änderung nur 304, versteckt gar keine Anfragen', async () => {
  let vis = true; const { gh, join } = await couple(), a = await join('blue', { visible: () => vis });
  await sleep(60); const from = gh.log.length; await sleep(120);
  const idle = gh.log.slice(from); assert.ok(idle.length > 2 && idle.every(e => e.status === 304));
  vis = false; await sleep(40); const h = gh.log.length; await sleep(80); assert.equal(gh.log.length, h); void a;
});

test('Widerrufenes Token: einmal melden, nicht weiterfragen, Ungesendetes überlebt neuen Schlüssel', async () => {
  const { gh, join } = await couple(), a = await join('blue'), c = await join('orange'); let auth = 0; a.b.onAuth(() => auth++);
  gh.tokens.delete(T); await a.store.insert('notes', { title: 'noch da' });
  await until(() => auth === 1); assert.match(a.b.status().error, /gilt nicht mehr/);
  assert.equal(await a.b.session(), null); assert.match(a.b.notice(), /gilt nicht mehr/);
  const n = gh.log.length; await sleep(100); assert.ok(gh.log.length - n <= 1); assert.equal(auth, 1);
  await assert.rejects(a.b.rekey(T), /bisherige/); gh.tokens.set('github_pat_neu', { write: true, gists: true });
  const keys = await a.b.rekey('github_pat_neu'); assert.equal(await a.b.session(), 'blue');
  open.push(a.b.subscribe({ change() {}, resync() {} }));
  assert.equal(await c.b.session(), null); assert.equal(await c.b.signIn(keys.orange), 'orange');
  await until(async () => (await a.b.sync()).pending === 0); await c.b.session(); await c.b.sync();
  assert.equal((await c.b.list('notes'))[0].title, 'noch da');
});
test('Rekey verlangt Schreibrecht und dasselbe Repo', async () => {
  const { gh, join } = await couple(), a = await join('blue');
  gh.tokens.set('github_pat_ro', { write: false }); await assert.rejects(a.b.rekey('github_pat_ro'), /nicht in das Repo schreiben/);
  gh.tokens.set('github_pat_no', { repo: false }); await assert.rejects(a.b.rekey('github_pat_no'), /nicht erreichbar/);
});
test('Rate-Limit: wartet, statt weiter anzufragen', async () => {
  const { gh, join } = await couple(), a = await join('blue');
  gh.limit = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) };
  await until(() => /Pause/.test(a.b.status().error)); const n = gh.log.length; await a.store.insert('notes', { title: 'x' }); await sleep(100);
  assert.equal(gh.log.length, n); assert.equal(a.b.status().pending, 1);
});

test('App zu, während etwas ungesendet ist: beim nächsten Start wird es gesendet', async () => {
  const { gh, join } = await couple(), storage = fakeStorage(), a = await join('blue', { storage });
  gh.offline = true; await a.store.insert('notes', { title: 'offline' }); open.splice(0).forEach(f => f());
  const again = await join(null, { storage }); assert.equal(again.store.rows('notes')[0].title, 'offline', 'startet auch offline');
  gh.offline = false; const c = await join('orange'); await until(() => c.store.rows('notes').length === 1);
});
test('Zweiter Tab: übernimmt Änderungen, meldet sich mit ab, verliert nichts', async () => {
  const { gh, keys, join } = await couple(), map = new Map(), mk = () => ({ storage: fakeStorage(Infinity, map), events: new EventTarget() }), o1 = mk(), o2 = mk();
  const t1 = await join('blue', o1), t2 = await join(null, o2); let out = 0; t2.b.onAuth(() => out++);
  const fire = (o, key) => o.events.dispatchEvent(Object.assign(new Event('storage'), { key }));
  gh.offline = true; await t1.store.insert('notes', { title: 'T1' }); await t2.store.insert('notes', { title: 'T2' }); fire(o1, 'bby-state');
  assert.equal(t1.store.rows('notes').length, 2); assert.equal(t2.store.rows('notes').length, 2);
  gh.offline = false; fire(o1, 'bby-state'); const c = await join('orange', {}); await until(() => c.store.rows('notes').length === 2); void keys;
  await t1.b.signOut(); fire(o2, 'bby-key'); assert.equal(out, 1); assert.equal(await t2.b.session(), null); await sleep(50); assert.equal(map.size, 0);
});
test('Speicher voll oder kaputt: App läuft weiter und holt sich alles neu', async () => {
  const { gh, join } = await couple(), storage = fakeStorage(), a = await join('blue', { storage });
  await a.store.insert('notes', { title: 'groß', body: 'x'.repeat(5000) }); await until(() => !a.b.status().pending);
  storage.max = 1500; gh.offline = true; await a.store.insert('goals', { title: 'klein' });
  assert.match(storage.getItem('bby-state'), /klein/); assert.equal(a.b.status().error, null); gh.offline = false;
  storage.max = Infinity; open.splice(0).forEach(f => f());
  const b = await join(null, { storage }); assert.equal(b.store.rows('notes').length, 1); assert.equal(b.store.rows('goals').length, 1);
  await until(() => !b.b.status().pending); open.splice(0).forEach(f => f());
  storage.setItem('bby-state', '{"id":kaputt'); const c = await join(null, { storage }); assert.equal(c.store.rows('goals').length, 1);
  storage.setItem('bby-key', 'bby1.kaputt'); const d = createGithub({ fetch: gh.fetch, storage, times }); assert.equal(await d.session(), null); assert.match(d.notice(), /beschädigt/);
});
test('Große Datenmenge läuft durch', async () => {
  const { join } = await couple(), a = await join('blue'), c = await join('orange'), body = Array.from({ length: 40000 }, () => Math.random()).join();
  await a.store.insert('notes', { title: 'riesig', body }); await until(() => c.store.rows('notes')[0]?.body === body, 8000);
});
test('Unlesbare Datei: Meldung, nichts wird überschrieben, der Rest geht', async () => {
  const { gh, join } = await couple(), a = await join('blue'); await a.store.insert('notes', { title: 'x' }); await until(() => !a.b.status().pending);
  gh.blobs.set('feed', Buffer.from('kein gültiger Inhalt, wirklich nicht')); gh.files.set('d/blue/notes', 'feed');
  await until(() => /entschlüsseln/.test(a.b.status().error)); await a.store.insert('notes', { title: 'y' }); await a.store.insert('goals', { title: 'z' });
  await until(() => gh.files.has('d/blue/goals')); assert.equal(gh.files.get('d/blue/notes'), 'feed'); assert.equal(a.store.rows('notes').length, 2);
});

test('Kalender-Abo: anlegen, bei Gym-Änderungen aktualisieren, Hilfe ohne Gist-Recht', async () => {
  const { gh, join } = await couple(), a = await join('blue'), c = await join('orange');
  gh.tokens.get(T).gists = false; await assert.rejects(a.b.enableCalendar(), /Account permissions/); gh.tokens.get(T).gists = true;
  const url = await a.b.enableCalendar(); assert.equal(url, 'https://gist.githubusercontent.com/darius/gist0/raw/gym.ics'); assert.equal(gh.gists.get('gist0').public, false);
  await until(() => c.store.couple.calendar_url === url);
  const g = await c.store.insert('gym', { starts_at: '2027-01-05T17:00:00Z', minutes: 60, focus: 'Rücken', note: 'privat' }); assert.equal(g.status, 'proposed');
  await until(() => a.store.rows('gym').length); await a.store.update('gym', g.id, { status: 'confirmed' });
  const text = () => gh.gists.get('gist0').files['gym.ics'].content; await until(() => text().includes('Rücken')); assert.ok(!text().includes('privat'));
  await c.store.rows('gym'); await until(() => c.store.rows('gym')[0].status === 'confirmed'); await c.store.remove('gym', g.id); await until(() => !text().includes('VEVENT'));
  assert.equal(await a.b.enableCalendar(), url); assert.equal(gh.gists.size, 1);
  assert.deepEqual(Object.keys(gh.gists.get('gist0').files).sort(), ['gym-blue.ics', 'gym-nur-blue.ics', 'gym-nur-orange.ics', 'gym-orange.ics', 'gym.ics']); assert.equal((await a.b.list('couple'))[0].calendar_split, true);
  await a.store.update('couple', 1, { calendar_split: false }); assert.equal(await a.b.enableCalendar(), url); assert.equal((await a.b.list('couple'))[0].calendar_split, true); // altes Abo umstellen
});
