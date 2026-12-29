// Merge și fără internet: ia mereu versiunea nouă, iar dacă nu se poate, pe cea salvată.
const C = 'carnet-franceza-3';
const FILES = ['./', 'css/app.css', 'js/cont.js', 'js/app.js', 'js/srs.js', 'js/cuvinte-a1.js', 'js/cuvinte-a2-b1.js', 'js/cuvinte-plus-a1.js', 'js/cuvinte-plus-a2.js', 'js/cuvinte-plus-b1.js', 'js/cuvinte-plus-b2.js', 'vendor/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('carnet-franceza-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  const net = () => fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; });
  e.respondWith(font ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
