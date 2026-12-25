// GitHub-Backend. Schnittstelle siehe backend-demo.js, Ablauf siehe SPEC.md.
// Lokaler Stand: files['blue/goals'] = { sha, rows: { rowKey: { t, r, p? } } }. p:1 = noch nicht hochgeladen.
// Mischen ist kommutativ (höchster t gewinnt), darum dürfen Tabs, Geräte und Wiederholungen sich beliebig überholen.
import { keyOf, TABLES } from './store.js';
import { makeKey, newDataKey, parseKey, REPO, seal, toB64, unseal, sealBytes, unsealBytes } from './crypto.js';
import { calendarFiles } from './ics.js';

const KEY = 'bby-key', STATE = 'bby-state', SETUP = 'bby-setup';
const OWN = ['letter_bodies', ...TABLES.filter(t => t !== 'answer_marks')]; // Reihenfolge = Upload: Brieftext vor Brief
const PATH = new RegExp(`^d/((?:blue|orange)/(?:${OWN.join('|')}))$`);
const DAILY = ['answers', 'moods'], INKS = ['blue', 'orange'];
const TXT = {
  auth: 'Dieser Schlüssel gilt nicht mehr. Das Token dahinter wurde gelöscht oder ist abgelaufen.',
  repo: 'Das Daten-Repo ist nicht erreichbar. Entweder stimmt der Name nicht oder das Token darf nicht darauf zugreifen.',
  write: 'Das Token darf nicht in das Repo schreiben. Es braucht unter „Repository permissions“ bei „Contents“ die Stufe „Read and write“.',
  gist: 'Das Token darf keinen Kalender anlegen. Öffne es auf GitHub, stell unter „Account permissions“ bei „Gists“ auf „Read and write“ und versuch es noch mal.',
  net: 'Keine Verbindung zu GitHub. Prüf dein Internet und versuch es noch mal.',
  full: 'Der Speicher auf diesem Gerät ist voll. Lass die App offen, bis alles gesendet ist.',
  broken: 'Eine Datei eurer Daten lässt sich nicht entschlüsseln. Sie bleibt unangetastet.',
  gone: 'Das gibt es nicht mehr.',
};
class Fail extends Error { constructor(kind, text, status, wait) { super(text); Object.assign(this, { kind, status, wait }); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Gewinner zweier Einträge. Bei gleichem Stand gilt er als gesendet, sobald eine Seite das weiß.
export function pick(a, b) {
  if (!a || !b) return a || b;
  if (a.t !== b.t) return a.t > b.t ? a : b;
  if (same(a.r, b.r)) return a.p ? b : a;
  return JSON.stringify(a.r) > JSON.stringify(b.r) ? a : b;
}

export function createGithub(opt = {}) {
  const net = opt.fetch || ((...a) => globalThis.fetch(...a)), storage = opt.storage || globalThis.localStorage;
  const api = opt.apiUrl || 'https://api.github.com', win = opt.events || globalThis, visible = opt.visible || (() => globalThis.document?.visibilityState !== 'hidden');
  const now = opt.now || Date.now, wait = { push: 400, poll: 4000, cal: 3000, retry: 400, ...opt.times };
  const authSubs = new Set(), statusSubs = new Set();
  let S = null, revoked = false, notice = null;

  // ---------- HTTP ----------
  async function req(token, method, path, { body, accept, etag, ok = [], keepalive } = {}) {
    let res;
    try {
      res = await net(api + path, { method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: !!keepalive, signal: AbortSignal.timeout(method === 'GET' ? 25000 : 60000),
        headers: { Authorization: `Bearer ${token}`, Accept: accept || 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(etag ? { 'If-None-Match': etag } : {}) }, body: body && JSON.stringify(body) });
    } catch { throw new Fail('net', TXT.net); }
    if (res.ok || ok.includes(res.status)) return res;
    if (res.status === 401) throw new Fail('auth', TXT.auth, 401);
    if (res.status === 403 || res.status === 429) {
      const after = +res.headers.get('retry-after'), left = res.headers.get('x-ratelimit-remaining'), reset = +res.headers.get('x-ratelimit-reset');
      const text = await res.text().catch(() => '');
      if (res.status === 429 || after || left === '0' || /rate limit|abuse/i.test(text)) {
        const ms = after ? after * 1000 : left === '0' && reset ? Math.min(3.6e6, Math.max(5000, reset * 1000 - now())) : 60000;
        throw new Fail('rate', `GitHub macht kurz Pause. Weiter in etwa ${Math.max(1, Math.ceil(ms / 60000))} Min.`, res.status, ms);
      }
      throw new Fail('denied', TXT.write, res.status);
    }
    if (res.status === 404) throw new Fail('missing', TXT.repo, 404);
    if (res.status === 409 || res.status === 422) throw new Fail('conflict', 'Gerade wurde gleichzeitig gespeichert. Versuch es noch mal.', res.status);
    throw new Fail('server', 'GitHub antwortet gerade nicht richtig. Es wird weiter versucht.', res.status);
  }
  const read = p => p.catch(() => { throw new Fail('net', TXT.net); }); // Inhalt brach mitten im Laden ab
  async function tree(key, etag) {
    const res = await req(key.t, 'GET', `/repos/${key.r}/git/trees/HEAD?recursive=1`, { etag, ok: [304, 409] });
    if (res.status === 304) return null;
    if (res.status === 409) return { files: [], etag: null }; // leeres Repo
    const j = await read(res.json());
    return { etag: res.headers.get('etag'), files: j.tree.filter(f => f.type === 'blob' && f.path.startsWith('d/')).map(f => ({ path: f.path, sha: f.sha })) };
  }
  const blob = async (key, f) => {
    const res = await req(key.t, 'GET', `/repos/${key.r}/git/blobs/${f.sha}`, { accept: 'application/vnd.github.raw+json' });
    const bytes = new Uint8Array(await read(res.arrayBuffer()));
    try { return await unseal(key.k, f.path, bytes); } catch { throw new Fail('broken', TXT.broken); }
  };
  async function put(key, path, rows, sha, keepalive) {
    const content = toB64(await seal(key.k, path, rows));
    const res = await req(key.t, 'PUT', `/repos/${key.r}/contents/${path}`, { body: { message: 'bby', content, ...(sha ? { sha } : {}) }, keepalive: keepalive && content.length < 5e4 });
    return (await read(res.json())).content.sha;
  }

  // ---------- Aufnahmen ----------
  // Eigener Branch: So bleibt der Datei-Baum, der alle paar Sekunden abgefragt wird, klein und Uploads stören die Daten nicht.
  const CLIPS = 'audio', clipPath = id => { if (!/^(blue|orange)\/[0-9a-f-]{36}$/.test(id)) throw new Error('Diese Aufnahme gibt es nicht.'); return `a/${id}`; }, clips = new Map();
  const keep = (id, blob) => { clips.delete(id); clips.set(id, blob); if (clips.size > 40) clips.delete(clips.keys().next().value); return blob; };
  async function putClip(s, blob) {
    if (blob.size > 6e6) throw new Error('Die Aufnahme ist zu lang. Bleib unter drei Minuten.');
    const id = `${s.me}/${crypto.randomUUID()}`, path = clipPath(id), type = new TextEncoder().encode(blob.type), raw = new Uint8Array(await blob.arrayBuffer()), plain = new Uint8Array(1 + type.length + raw.length);
    plain[0] = type.length; plain.set(type, 1); plain.set(raw, 1 + type.length);
    const body = { message: 'bby', branch: CLIPS, content: toB64(await sealBytes(s.key.k, path, plain)) };
    for (let n = 0; ; n++) {
      try { await req(s.key.t, 'PUT', `/repos/${s.key.r}/contents/${path}`, { body }); break; }
      catch (e) {
        if (n > 4 || !['missing', 'conflict'].includes(e.kind)) throw e;
        if (e.kind === 'missing') { // Branch fehlt noch
          const { sha } = await read((await req(s.key.t, 'GET', `/repos/${s.key.r}/commits/HEAD`)).json());
          await req(s.key.t, 'POST', `/repos/${s.key.r}/git/refs`, { body: { ref: 'refs/heads/' + CLIPS, sha }, ok: [422] });
        }
        await sleep(wait.retry * 2 ** n);
      }
    }
    keep(id, blob); return id;
  }
  async function getClip(s, id) {
    if (clips.has(id)) return keep(id, clips.get(id));
    const path = clipPath(id), res = await req(s.key.t, 'GET', `/repos/${s.key.r}/contents/${path}?ref=${CLIPS}`, { accept: 'application/vnd.github.raw+json' }), bytes = new Uint8Array(await read(res.arrayBuffer()));
    let b; try { b = await unsealBytes(s.key.k, path, bytes); } catch { throw new Error('Diese Aufnahme ist beschädigt.'); }
    return keep(id, new Blob([b.subarray(1 + b[0])], { type: new TextDecoder().decode(b.subarray(1, 1 + b[0])) }));
  }

  // ---------- Lokaler Stand ----------
  const stateId = key => `${key.r}|${key.m}|${key.k}`;
  const file = (s, name) => s.files[name] ||= { sha: null, rows: {} };
  const dirtyOf = s => Object.keys(s.files).filter(n => Object.values(s.files[n].rows).some(e => e.p));
  const pendingOf = s => Object.values(s.files).reduce((n, f) => n + Object.values(f.rows).filter(e => e.p).length, 0);
  const valid = e => e && typeof e === 'object' && Number.isFinite(e.t) && (e.r === null || typeof e.r === 'object');
  function parseState(raw, id) {
    try {
      const o = JSON.parse(raw);
      if (o.id !== id || typeof o.files !== 'object') return null;
      for (const n of Object.keys(o.files)) {
        if (!PATH.test('d/' + n) || !o.files[n]?.rows) { delete o.files[n]; o.full = false; continue; }
        for (const k of Object.keys(o.files[n].rows)) if (!valid(o.files[n].rows[k])) { delete o.files[n].rows[k]; o.files[n].sha = null; }
      }
      return o;
    } catch { return null; }
  }
  function open(raw) {
    const key = parseKey(raw), s = { raw, key, me: key.m, files: {}, views: {}, max: 0, full: false, cal: 0, calAt: 0, etag: null, bad: new Map(), online: true, error: null, calError: null, saveError: null, fails: 0, until: 0, handlers: new Set(), last: null, lock: Promise.resolve() };
    const text = storage.getItem(STATE), o = parseState(text, stateId(key));
    if (o) { s.files = o.files; s.full = !!o.full; s.cal = o.cal || 0; s.last = text; for (const f of Object.values(s.files)) for (const e of Object.values(f.rows)) s.max = Math.max(s.max, e.t); }
    return s;
  }
  const alive = s => S === s && !s.dead;
  function absorbStorage(s) { // Änderungen anderer Tabs übernehmen
    const text = storage.getItem(STATE);
    if (!text || text === s.last) return;
    s.last = text;
    const o = parseState(text, stateId(s.key)); if (!o) return;
    if (o.cal && !s.cal) { s.cal = 1; s.calAt = now() + wait.cal * 3; }
    mergeIn(s, Object.fromEntries(Object.entries(o.files).map(([n, f]) => [n, f.rows])));
    if (dirtyOf(s).length) planPush(s, wait.push * 12); // der andere Tab sendet zuerst
  }
  function save(s) {
    if (!alive(s) || storage.getItem(KEY) !== s.raw) return;
    absorbStorage(s);
    const pack = (files, full) => JSON.stringify({ v: 1, id: stateId(s.key), full, cal: s.cal, files });
    let text = pack(s.files, s.full); s.saveError = null;
    if (text === s.last) return;
    try { storage.setItem(STATE, text); } catch {
      // Speicher voll: wenigstens das Ungesendete sichern, der Rest kommt beim nächsten Start von GitHub
      text = pack(Object.fromEntries(dirtyOf(s).map(n => [n, { sha: null, rows: Object.fromEntries(Object.entries(s.files[n].rows).filter(([, e]) => e.p)) }])), false);
      try { storage.setItem(STATE, text); } catch { s.saveError = TXT.full; }
    }
    s.last = text;
  }

  // ---------- Gemischte Sicht ----------
  const NEEDS = { answers: ['answers', 'answer_marks'] };
  function view(s, t) {
    if (s.views[t]) return s.views[t];
    const src = t === 'answer_marks' ? 'answers' : t, b = s.files['blue/' + src]?.rows || {}, o = s.files['orange/' + src]?.rows || {}, out = new Map();
    for (const k of new Set([...Object.keys(b), ...Object.keys(o)])) {
      const e = !b[k] ? o[k] : !o[k] ? b[k] : b[k].t > o[k].t ? b[k] : o[k];
      if (e.r) out.set(k, e.r);
    }
    if (t === 'answer_marks') for (const [k, r] of out) out.set(k, { day: r.day, member: r.member });
    if (t === 'answers') { const mine = new Set([...out.values()].filter(r => r.member === s.me).map(r => r.day)); for (const [k, r] of out) if (r.member !== s.me && !mine.has(r.day)) out.delete(k); }
    return s.views[t] = out;
  }
  function mergeIn(s, incoming) { // { 'blue/goals': rows }: mischt und meldet nur, was sich sichtbar ändert
    const touched = [...new Set(Object.keys(incoming).flatMap(n => NEEDS[n.split('/')[1]] || [n.split('/')[1]]))].filter(t => t !== 'letter_bodies');
    const before = touched.map(t => view(s, t));
    for (const [n, rows] of Object.entries(incoming)) {
      const f = file(s, n);
      for (const [k, e] of Object.entries(rows)) { if (!valid(e)) continue; f.rows[k] = pick(f.rows[k], e); s.max = Math.max(s.max, e.t); }
      for (const t of NEEDS[n.split('/')[1]] || [n.split('/')[1]]) delete s.views[t];
    }
    const events = [];
    touched.forEach((t, i) => {
      const a = before[i], b = view(s, t);
      for (const [k, r] of a) if (!b.has(k)) events.push([t, 'DELETE', { ...r }]);
      for (const [k, r] of b) if (!a.has(k)) events.push([t, 'INSERT', { ...r }]); else if (!same(a.get(k), r)) events.push([t, 'UPDATE', { ...r }]);
    });
    if (events.some(e => e[0] === 'gym')) { s.calSent = null; if (s.calMine > now() - 60000) touchCalendar(s); } // beide änderten gleichzeitig: Abo noch mal schreiben
    if (!s.handlers.size || !events.length) return;
    if (events.length > 40) s.handlers.forEach(h => h.resync()); else for (const e of events) s.handlers.forEach(h => h.change(...e));
  }
  function write(entries) { // [[table, key, row|null]] in die eigene Datei, sofort lokal
    const s = need();
    for (const [t, k, r] of entries) {
      s.max = Math.max(now(), s.max + 1);
      file(s, `${s.me}/${t}`).rows[k] = { t: s.max, r, p: 1 };
      for (const v of NEEDS[t] || [t]) delete s.views[v];
    }
    if (entries.some(([t]) => t === 'gym')) { s.calMine = now(); touchCalendar(s); }
    save(s); planPush(s, wait.push); tell();
  }
  const touchCalendar = s => { if (view(s, 'couple').get('1')?.gist_id) { s.cal = 1; s.calAt = now() + wait.cal; } };
  const need = () => { if (!S || S.dead) throw new Error('Du bist nicht angemeldet.'); return S; };

  // ---------- Abgleich ----------
  const status = () => S ? { online: S.online, pending: pendingOf(S), error: revoked ? TXT.auth : S.saveError || S.error || S.calError } : { online: true, pending: 0, error: notice };
  let lastStatus = '';
  const tell = () => { const st = status(), j = JSON.stringify(st); if (j === lastStatus) return; lastStatus = j; statusSubs.forEach(f => f(st)); };
  const locked = (s, fn) => { const p = s.lock.then(fn); s.lock = p.catch(() => {}); return p; };

  async function pull(s, fresh) {
    const tr = await tree(s.key, fresh ? null : s.etag);
    if (!tr || !alive(s) && !s.trial) return;
    const shas = new Map(tr.files.map(f => [f.path.slice(2), f.sha]));
    for (const [n, sha] of s.bad) if (shas.get(n) !== sha) s.bad.delete(n); // ersetzt oder repariert
    for (const [n, f] of Object.entries(s.files)) if (f.sha && !shas.has(n)) f.sha = null; // im Repo gelöscht: beim nächsten Senden neu anlegen
    const want = tr.files.filter(f => PATH.test(f.path)).map(f => ({ ...f, name: f.path.slice(2) })).filter(f => s.files[f.name]?.sha !== f.sha && s.bad.get(f.name) !== f.sha);
    const got = await Promise.all(want.map(async f => { try { return { f, rows: await blob(s.key, f) }; } catch (e) { if (e.kind !== 'broken') throw e; return { f }; } }));
    if (!alive(s) && !s.trial) return;
    const good = got.filter(g => g.rows && typeof g.rows === 'object');
    for (const g of got) if (!good.includes(g)) s.bad.set(g.f.name, g.f.sha);
    for (const g of good) file(s, g.f.name).sha = g.f.sha;
    s.full = true; s.etag = tr.etag;
    mergeIn(s, Object.fromEntries(good.map(g => [g.f.name, g.rows])));
    if (got.length) save(s);
    return tr.files.length;
  }
  async function push(s, keepalive) {
    for (let tries = 0; alive(s);) {
      const name = OWN.map(t => `${s.me}/${t}`).find(n => !s.bad.has(n) && s.files[n] && Object.values(s.files[n].rows).some(e => e.p));
      if (!name) return;
      const f = s.files[name], sent = { ...f.rows };
      try {
        const sha = await put(s.key, 'd/' + name, Object.fromEntries(Object.entries(sent).map(([k, e]) => [k, { t: e.t, r: e.r }])), f.sha, keepalive);
        if (!alive(s)) return;
        f.sha = sha; tries = 0;
        for (const [k, e] of Object.entries(sent)) if (e.p && f.rows[k] === e) f.rows[k] = { t: e.t, r: e.r };
        save(s); tell();
      } catch (e) {
        if (e.kind !== 'conflict' || ++tries > 6) throw e;
        await sleep(wait.retry * 2 ** (tries - 1) * (.5 + Math.random()));
        f.sha = null; // zwingt den Abgleich, die Datei neu zu laden
        await pull(s, true);
      }
    }
  }
  const gistFiles = s => Object.fromEntries(Object.entries(calendarFiles([...view(s, 'gym').values()])).map(([k, content]) => [k, { content }]));
  async function patchCalendar(s) {
    const c = view(s, 'couple').get('1');
    if (!c?.gist_id) { s.cal = 0; return; }
    const files = gistFiles(s), content = JSON.stringify(files), mark = s.calAt;
    if (content !== s.calSent) {
      try { await req(s.key.t, 'PATCH', `/gists/${c.gist_id}`, { body: { files } }); s.calError = null; s.calSent = content; }
      catch (e) { if (!['missing', 'denied'].includes(e.kind)) throw e; s.calError = 'Das Kalender-Abo lässt sich nicht mehr aktualisieren. Schalte es in den Einstellungen neu ein.'; }
    }
    if (s.calAt === mark) s.cal = 0;
    save(s);
  }
  function cycle(s, { only, keepalive, now: hurry } = {}) {
    return locked(s, async () => {
      if (!alive(s) || revoked || now() < s.until) return;
      try {
        let late;
        try { await push(s, keepalive); } catch (e) { if (only || !['denied', 'conflict', 'missing'].includes(e.kind)) throw e; late = e; } // Lesen geht vielleicht trotzdem
        if (!only || s.cal && hurry) await pull(s);
        if (alive(s) && s.cal && !dirtyOf(s).length && (hurry || now() >= s.calAt)) await patchCalendar(s);
        if (late) throw late;
        s.online = true; s.fails = 0; s.error = s.bad.size ? TXT.broken : null;
      } catch (e) {
        if (!alive(s)) return;
        s.fails++; s.online = e.kind !== 'net'; s.error = e.kind === 'net' ? null : e.message || TXT.net;
        if (e.kind === 'rate') s.until = now() + e.wait;
        if (e.kind === 'auth') { revoked = true; halt(s); tell(); authSubs.forEach(f => f()); return; }
      }
      tell();
    });
  }
  const pause = s => Math.max(s.until - now(), s.fails ? Math.min(60000, wait.poll * 2 ** Math.min(s.fails - 1, 5)) : wait.poll);
  function planPush(s, ms) { if (s.pushT || !s.handlers.size) return; s.pushT = setTimeout(async () => { s.pushT = null; if (now() < s.until) return; await cycle(s, { only: true }); }, ms); }
  function planPoll(s, ms) { clearTimeout(s.pollT); if (!s.handlers.size || revoked || s.dead) return; s.pollT = setTimeout(async () => { if (visible() || dirtyOf(s).length) await cycle(s); if (visible() || dirtyOf(s).length) planPoll(s, pause(s)); }, ms); }
  const halt = s => { clearTimeout(s.pollT); clearTimeout(s.pushT); s.pushT = null; };

  const wake = () => { if (S && visible()) { S.fails = 0; planPoll(S, 0); } };
  const onVisible = () => { if (visible()) wake(); else if (S && (dirtyOf(S).length || S.cal)) cycle(S, { only: true, keepalive: true, now: true }); };
  const onOffline = () => { if (S) { S.online = false; tell(); } };
  const onStorage = e => {
    if (!S) return;
    if (e.key === STATE) { absorbStorage(S); tell(); }
    if ((e.key === KEY || e.key === null) && storage.getItem(KEY) !== S.raw) { close(); authSubs.forEach(f => f()); }
  };
  const close = () => { if (S) { halt(S); S.dead = true; S = null; } revoked = false; };
  const listen = on => { const f = on ? 'addEventListener' : 'removeEventListener'; for (const [n, h] of [['focus', wake], ['online', wake], ['pageshow', wake], ['offline', onOffline], ['storage', onStorage], ['pagehide', onVisible]]) win[f]?.(n, h); (opt.events || globalThis.document)?.[f]?.('visibilitychange', onVisible); };

  // ---------- Einrichtung ----------
  const cleanRepo = r => { const s = String(r || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '').replace(/\.git$/, ''); if (!REPO.test(s)) throw new Error('Das Repo braucht die Form „name/bby-data“.'); return s; };
  async function checkRepo(token, repo) {
    if (!/^[\x21-\x7e]{10,}$/.test(token)) throw new Error('Das Token fehlt oder ist unvollständig. Kopier es noch einmal ganz.');
    if (/^gh[a-z]_/.test(token)) throw new Error('Das ist ein klassisches Token mit Zugriff auf alle deine Repos. Erstell bitte ein „fine-grained“ Token nur für dieses Repo.');
    const j = await read((await req(token, 'GET', `/repos/${repo}`)).json());
    if (j.private !== true) throw new Error('Dieses Repo ist öffentlich. Stell es auf GitHub zuerst auf „Private“ und versuch es dann noch mal.');
    if (j.permissions?.push === false) throw new Error(TXT.write);
  }
  const modern = () => { if (typeof DecompressionStream === 'undefined' || !AbortSignal.timeout) throw new Error('Dieser Browser ist zu alt. Aktualisiere dein Gerät, auf dem iPhone mindestens auf iOS 16.4.'); };
  const setupError = e => { if (e.kind === 'auth') throw new Error('GitHub kennt dieses Token nicht. Kopier es noch einmal ganz.'); throw e; };
  const readSetup = () => { try { const o = JSON.parse(storage.getItem(SETUP)); return parseKey(o.blue).k && parseKey(o.orange).k && INKS.includes(o.me) ? o : null; } catch { return null; } };
  const both = (r, t, k) => Object.fromEntries(INKS.map(m => [m, makeKey({ r, t, k, m })]));

  // ---------- Schnittstelle ----------
  const stampRow = t => ['gym', 'notes'].includes(t) ? { updated_at: new Date(now()).toISOString() } : {};
  const iso = () => new Date(now()).toISOString();
  const known = t => { if (!TABLES.includes(t) || t === 'answer_marks') throw new Error('Das lässt sich hier nicht speichern.'); };
  const find = (t, id) => { const k = keyOf(t, id), r = view(need(), t).get(k); if (!r) throw new Error(TXT.gone); return [k, r]; };
  const bodyOf = id => { const s = need(); let best = null; for (const m of INKS) { const e = s.files[m + '/letter_bodies']?.rows[id]; if (e && (!best || e.t > best.t)) best = e; } if (!best?.r) throw new Error('Der Brieftext ist noch unterwegs. Versuch es gleich noch mal.'); return best.r.body; };

  const self = {
    async session() {
      const raw = storage.getItem(KEY);
      if (!raw) { close(); return null; }
      const again = revoked;
      if (!S || S.raw !== raw) { close(); try { S = open(raw); } catch { notice = 'Der gespeicherte Schlüssel ist beschädigt. Füg ihn bitte noch einmal ein.'; return null; } }
      const s = S;
      if (again || !s.full) {
        try { await locked(s, () => pull(s, true)); revoked = false; s.online = true; s.error = s.bad.size ? TXT.broken : null; }
        catch (e) { if (e.kind === 'auth') { revoked = true; tell(); return null; } if (!s.full) throw e; revoked = false; }
      }
      notice = null; tell();
      return S === s ? s.me : self.session();
    },
    async signIn(text) {
      modern();
      const key = parseKey(text), raw = makeKey(key), s = open(raw);
      s.trial = true;
      let count;
      try { count = await pull(s, true); } catch (e) { throw e.kind === 'auth' ? new Error(TXT.auth) : e; }
      if (s.bad.size && !Object.values(s.files).some(f => f.sha)) throw new Error('Dieser Schlüssel passt nicht zu den Daten im Repo.');
      if (!count) throw new Error('In diesem Repo liegen noch keine Daten. Richte die App zuerst ein.');
      try { storage.setItem(KEY, raw); if (storage.getItem(KEY) !== raw) throw 0; } catch { throw new Error('Dieser Browser speichert nichts, vielleicht wegen eines privaten Fensters. Öffne die App normal.'); }
      close(); s.trial = false; S = s; notice = null; save(s);
      storage.removeItem(SETUP);
      try { globalThis.navigator?.storage?.persist?.()?.catch?.(() => {}); } catch { /* nur eine Bitte */ }
      tell();
      return s.me;
    },
    putAudio: blob => putClip(need(), blob),
    getAudio: id => getClip(need(), id),
    async signOut() { close(); clips.clear(); notice = null; for (const k of [KEY, STATE, SETUP]) storage.removeItem(k); for (let i = (storage.length || 0) - 1; i >= 0; i--) { const k = storage.key(i); if (k.startsWith('bby-') && !k.startsWith('bby-demo')) storage.removeItem(k); } tell(); authSubs.forEach(f => f()); },
    onAuth(fn) { authSubs.add(fn); return () => authSubs.delete(fn); },

    async list(t) { if (!TABLES.includes(t)) throw new Error('Unbekannte Tabelle.'); return [...view(need(), t).values()].map(r => ({ ...r })); },
    async insert(t, row) {
      known(t); const s = need();
      const r = DAILY.includes(t) ? { updated_at: iso(), created_at: iso(), ...row, member: s.me }
        : { id: crypto.randomUUID(), created_at: iso(), ...(t === 'gym' ? { proposed_by: s.me, status: 'proposed' } : { created_by: s.me }), ...stampRow(t), ...row };
      if (t === 'letters') delete r.body;
      write([[t, keyOf(t, r), r]]); return { ...r };
    },
    async upsert(t, row) {
      known(t); const s = need();
      const base = DAILY.includes(t) ? { ...row, member: s.me } : { id: crypto.randomUUID(), ...row }, old = view(s, t).get(keyOf(t, base));
      const r = { ...(DAILY.includes(t) ? {} : old), created_at: old?.created_at || iso(), updated_at: iso(), ...base };
      if (t === 'letters') delete r.body;
      write([[t, keyOf(t, r), r]]); return { ...r };
    },
    async update(t, id, patch) {
      known(t); absorbStorage(need());
      const [k, old] = t === 'couple' && !view(need(), t).size ? ['1', { id: 1, start_date: null, calendar_url: null, gist_id: null }] : find(t, id);
      const r = { ...old, ...patch, ...stampRow(t) };
      if (t === 'letters') delete r.body;
      write([[t, k, r]]); return { ...r };
    },
    async remove(t, id) { known(t); const [k] = find(t, id); write([[t, k, null], ...(t === 'letters' ? [['letter_bodies', k, null]] : [])]); },

    async createLetter({ body, ...l }) {
      const s = need(), r = { open_at: null, hint: null, ...l, id: crypto.randomUUID(), from_id: s.me, to_id: s.me === 'blue' ? 'orange' : 'blue', opened_at: null, created_at: iso() };
      write([['letter_bodies', r.id, { letter_id: r.id, body }], ['letters', r.id, r]]); return { ...r };
    },
    async openLetter(id) {
      const [k, l] = find('letters', id);
      if (l.to_id !== need().me) throw new Error('Dieser Brief ist nicht für dich.');
      if (l.open_at && Date.parse(l.open_at) > now()) throw new Error('Noch versiegelt.');
      const body = bodyOf(k);
      if (!l.opened_at) write([['letters', k, { ...l, opened_at: iso() }]]);
      return body;
    },
    async letterBody(id) { const [k, l] = find('letters', id); if (l.from_id !== need().me) throw new Error('Noch versiegelt.'); return bodyOf(k); },

    subscribe(h) {
      const s = need(); s.handlers.add(h);
      if (s.handlers.size === 1) listen(true);
      absorbStorage(s); planPoll(s, 0);
      return () => { if (!s.handlers.delete(h) || s.handlers.size) return; listen(false); halt(s); };
    },
    status, onStatus(fn) { statusSubs.add(fn); return () => statusSubs.delete(fn); },
    // Sofort abgleichen, z. B. vor dem Abmelden
    async sync() { const s = need(); await cycle(s, { now: true }); return status(); },

    async enableCalendar() {
      const s = need(), c = view(s, 'couple').get('1') || {};
      const body = () => ({ description: 'DUO', files: gistFiles(s) });
      try {
        if (c.gist_id && c.calendar_url) {
          try { await req(s.key.t, 'PATCH', `/gists/${c.gist_id}`, { body: body() }); s.calError = null; if (!c.calendar_split) await self.update('couple', 1, { calendar_split: true }); tell(); return c.calendar_url; }
          catch (e) { if (e.kind !== 'missing') throw e; } // Gist gelöscht: neu anlegen
        }
        const g = await read((await req(s.key.t, 'POST', '/gists', { body: { ...body(), public: false } })).json());
        const url = `https://gist.githubusercontent.com/${g.owner.login}/${g.id}/raw/gym.ics`;
        await self.update('couple', 1, { gist_id: g.id, calendar_url: url, calendar_split: true });
        s.calError = null; tell();
        return url;
      } catch (e) { throw ['denied', 'missing'].includes(e.kind) ? new Error(TXT.gist) : e; }
    },
    // Ohne Brieftexte und Antworten, die man in der App noch nicht sehen darf
    async exportData() {
      const s = need(), out = {};
      for (const t of TABLES) out[t] = await self.list(t);
      out.letter_bodies = out.letters.filter(l => l.from_id === s.me || l.opened_at).flatMap(l => { try { return [{ letter_id: l.id, body: bodyOf(l.id) }]; } catch { return []; } });
      return { app: 'DUO', exported_at: iso(), ...out };
    },

    // Für Anmeldung und Einstellungen
    notice: () => revoked ? TXT.auth : notice,
    hasKey: () => !!storage.getItem(KEY),
    repo: () => S?.key.r || null,
    whoami: () => S?.me || null,
    openSetup: () => readSetup(), // Schlüssel einer Einrichtung, die noch nicht abgeschlossen wurde
    async setup({ token, repo, names, start_date, me }) {
      modern();
      token = String(token || '').trim(); repo = cleanRepo(repo);
      const name = { blue: names?.blue?.trim(), orange: names?.orange?.trim() };
      if (!name.blue || !name.orange) throw new Error('Tragt bitte beide Namen ein.');
      if (!INKS.includes(me)) throw new Error('Wähl aus, welche Farbe du bist.');
      if (start_date && !/^\d{4}-\d\d-\d\d$/.test(start_date)) throw new Error('Das Datum stimmt nicht.');
      await checkRepo(token, repo).catch(setupError);
      const old = readSetup(), resume = old && parseKey(old.blue).r === repo ? parseKey(old.blue).k : null;
      const files = (await tree({ r: repo, t: token })).files;
      const k = resume || newDataKey(), key = { r: repo, t: token, k };
      if (files.length) { // nur eine eigene, abgebrochene Einrichtung darf fortgesetzt werden
        try { if (!resume || files.some(f => !/\/(members|couple)$/.test(f.path))) throw 0; for (const f of files) await blob(key, f); } catch (e) { if (e?.kind && e.kind !== 'broken') throw e; throw new Error('In diesem Repo liegen schon DUO-Daten. Melde dich mit deinem vorhandenen Schlüssel an.'); }
      }
      const keys = both(repo, token, k), t = now(), at = iso();
      try { storage.setItem(SETUP, JSON.stringify({ ...keys, me, names: name })); } catch { /* geht auch ohne */ }
      const parts = { members: Object.fromEntries(INKS.map(m => [m, { t, r: { id: m, name: name[m], ink: m, created_at: at } }])), couple: { 1: { t, r: { id: 1, start_date: start_date || null, calendar_url: null, gist_id: null } } } };
      for (const [table, rows] of Object.entries(parts)) {
        const path = `d/${me}/${table}`;
        for (let i = 0; ; i++) {
          try { await put(key, path, rows, (i ? (await tree(key)).files : files).find(f => f.path === path)?.sha); break; }
          catch (e) { if (e.kind === 'missing') throw new Error(TXT.write); if (e.kind !== 'conflict' || i > 4) throw e; await sleep(wait.retry * 2 ** i); }
        }
      }
      return keys;
    },
    // Neues Token, gleicher Datenschlüssel. Dieses Gerät wechselt sofort.
    async rekey(token) {
      token = String(token || '').trim();
      const raw = storage.getItem(KEY); if (!raw) throw new Error('Dafür muss dein bisheriger Schlüssel auf diesem Gerät liegen.');
      const old = parseKey(raw);
      if (token === old.t) throw new Error('Das ist das bisherige Token. Erstell auf GitHub ein neues.');
      await checkRepo(token, old.r).catch(setupError);
      try { await req(token, 'POST', `/repos/${old.r}/git/blobs`, { body: { content: 'bby', encoding: 'utf-8' } }); } // Schreibprobe, ändert nichts Sichtbares
      catch (e) { if (['missing', 'denied'].includes(e.kind)) throw new Error(TXT.write); throw e; }
      if (!(await tree({ ...old, t: token })).files.length) throw new Error('In diesem Repo liegen keine Daten.');
      const keys = both(old.r, token, old.k), mine = keys[old.m];
      storage.setItem(KEY, mine);
      if (S) { S.raw = mine; S.key = { ...S.key, t: token }; S.etag = null; S.until = 0; S.fails = 0; revoked = false; S.error = null; notice = null; planPoll(S, 0); tell(); }
      return keys;
    },
  };
  return self;
}
