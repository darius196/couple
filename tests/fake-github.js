// GitHub im Speicher: genau die Endpunkte und Statuscodes, die das Backend benutzt
import { createHash } from 'node:crypto';
const sha1 = b => createHash('sha1').update(b).digest('hex');
export function fakeGithub({ repo = 'darius/bby-data', isPrivate = true, latency = 0 } = {}) {
  const g = { files: new Map(), branches: new Map(), blobs: new Map(), gists: new Map(), tokens: new Map([['github_pat_eins', { write: true, gists: true }]]), log: [], offline: false, isPrivate, limit: null, failNext: null, loseNext: false, hook: null };
  const json = (status, o, h = {}) => new Response(status === 304 ? null : JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...h } });
  g.fetch = async (url, o = {}) => {
    const u = new URL(url), m = o.method || 'GET', token = (o.headers.Authorization || '').replace('Bearer ', ''), body = o.body ? JSON.parse(o.body) : null;
    const entry = { m, url, body: o.body || '', status: 0 }; g.log.push(entry);
    if (latency) await new Promise(r => setTimeout(r, latency * Math.random()));
    if (g.offline) throw new TypeError('Failed to fetch');
    const done = r => { entry.status = r.status; return r; };
    if (g.hook) await g.hook(entry);
    if (g.limit) return done(json(403, { message: 'API rate limit exceeded' }, g.limit));
    if (g.failNext && g.failNext.m === m) { const f = g.failNext; g.failNext = null; return done(json(f.status, { message: f.message || 'x' })); }
    const t = g.tokens.get(token); if (!t) return done(json(401, { message: 'Bad credentials' }));
    const p = u.pathname;
    if (p === '/gists' || p.startsWith('/gists/')) {
      if (!t.gists) return done(json(403, { message: 'Resource not accessible by personal access token' }));
      if (m === 'POST') { const id = 'gist' + g.gists.size; g.gists.set(id, body); return done(json(201, { id, owner: { login: 'darius' } })); }
      const id = p.split('/')[2]; if (!g.gists.has(id)) return done(json(404, {}));
      Object.assign(g.gists.get(id).files, body.files); return done(json(200, { id }));
    }
    const base = `/repos/${repo}`; if (p !== base && !p.startsWith(base + '/') || t.repo === false) return done(json(404, { message: 'Not Found' }));
    const rest = p.slice(base.length);
    if (rest === '') return done(json(200, { private: g.isPrivate, permissions: { push: true } }));
    if (rest === '/git/trees/HEAD') {
      if (!g.files.size) return done(json(409, { message: 'Git Repository is empty.' }));
      const tree = [...g.files].map(([path, sha]) => ({ path, sha, type: 'blob' })), etag = `W/"${sha1(JSON.stringify(tree))}"`;
      return done(o.headers['If-None-Match'] === etag ? json(304) : json(200, { tree }, { etag }));
    }
    if (rest === '/git/blobs' && m === 'POST') return done(t.write ? json(201, {}) : json(403, { message: 'Resource not accessible by personal access token' }));
    if (rest.startsWith('/git/blobs/')) { const b = g.blobs.get(rest.slice(11)); return done(b ? new Response(b) : json(404, {})); }
    if (rest === '/commits/HEAD') return done(json(200, { sha: 'kopf' }));
    if (rest === '/git/refs' && m === 'POST') { const b = body.ref.replace('refs/heads/', ''); if (g.branches.has(b)) return done(json(422, { message: 'Reference already exists' })); g.branches.set(b, new Map()); return done(json(201, {})); }
    if (rest.startsWith('/contents/') && m === 'GET') { const b = g.branches.get(u.searchParams.get('ref'))?.get(rest.slice(10)); return done(b ? new Response(b) : json(404, {})); }
    if (rest.startsWith('/contents/') && m === 'PUT' && body.branch) {
      if (!t.write) return done(json(403, { message: 'Resource not accessible by personal access token' }));
      const b = g.branches.get(body.branch); if (!b) return done(json(404, { message: 'Branch not found' }));
      b.set(rest.slice(10), Buffer.from(body.content, 'base64')); return done(json(201, { content: { sha: 'x' } }));
    }
    if (rest.startsWith('/contents/') && m === 'PUT') {
      if (!t.write) return done(json(403, { message: 'Resource not accessible by personal access token' }));
      const path = rest.slice(10), cur = g.files.get(path);
      if (cur && !body.sha) return done(json(422, { message: "sha wasn't supplied" }));
      if (body.sha && body.sha !== cur) return done(json(409, { message: 'does not match' }));
      const b = Buffer.from(body.content, 'base64'), sha = sha1(b); g.blobs.set(sha, b); g.files.set(path, sha);
      if (g.loseNext) { g.loseNext = false; throw new TypeError('Failed to fetch'); }
      return done(json(cur ? 200 : 201, { content: { sha } }));
    }
    return done(json(404, {}));
  };
  return g;
}
export function fakeStorage(max = Infinity, map = new Map()) {
  return { max, map, getItem: k => map.has(k) ? map.get(k) : null, removeItem: k => { map.delete(k); },
    setItem(k, v) { if (String(v).length > this.max) throw new DOMException('voll', 'QuotaExceededError'); map.set(k, String(v)); } };
}
