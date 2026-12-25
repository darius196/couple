// Eigene Dateien: erst Netz, bei Ausfall oder nach 4 s der Cache. Andere Hosts (api.github.com) werden nie angefasst.
const CACHE = 'bby-v6', ROOT = new URL('./', self.location).href;
const FILES = ['./', 'manifest.webmanifest', 'css/base.css', 'css/account.css', 'css/everyday.css', 'css/plan.css', 'css/romanian.css', 'vendor/preact.js', 'fonts/bagel.woff2', 'fonts/familjen.woff2', 'fonts/familjen-italic.woff2', 'icons/icon.svg', 'icons/icon-180.png',
  'js/date-ideas.js', ...['app', 'store', 'ui', 'dates', 'milestones', 'crypto', 'ics', 'backend-github', 'backend-demo', 'questions', 'romanian', 'audio'].map(n => `js/${n}.js`),
  ...['gate', 'today', 'board', 'gym', 'letters', 'more', 'notes', 'datenight', 'countdowns', 'questions', 'mood', 'settings', 'romanian'].map(n => `js/screens/${n}.js`)];
const load = async url => { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok && !r.redirected) { const c = r.clone(); await caches.open(CACHE).then(k => k.put(url, c)).catch(() => {}); } return r; };
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(Promise.allSettled(FILES.map(f => load(new URL(f, ROOT).href)))); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('bby-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request, page = r.mode === 'navigate';
  if (r.method !== 'GET' || !r.url.startsWith(ROOT)) return;
  const url = page ? ROOT : r.url.split(/[?#]/)[0];
  e.respondWith((async () => {
    const net = load(url), hit = () => caches.match(url, { cacheName: CACHE });
    net.catch(() => {});
    const slow = new Promise(ok => setTimeout(async () => { const c = await hit(); if (c) ok(c); }, 4000));
    try { const res = await Promise.race([net, slow]); return res.ok ? res : await hit() || res; }
    catch { return await hit() || Response.error(); }
  })());
});
