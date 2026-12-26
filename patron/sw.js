const V = 'patron-v11';
const FILES = ['./', 'index.html', 'engine.js', 'techniques.js', 'bases.js', 'catalogue.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES))); self.skipWaiting(); });
// ne supprime que ses propres anciens caches, les autres gadgets partagent la même origine
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('patron-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// réseau d'abord, cache si hors ligne
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const k = res.clone(); caches.open(V).then(c => c.put(r, k)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true })));
});
