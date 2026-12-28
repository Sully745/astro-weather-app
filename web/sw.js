// Offline support: keep the app files cached. Forecast data is stored by the
// app itself, so the last forecast still shows without a connection.
const CACHE = 'astro-weather-v2';
const FILES = ['./', 'index.html', 'engine.js', 'skydata.js', 'sky.js', 'camera.js', 'darksites.js', 'mapview.js', 'app.js',
  'lib/leaflet.js', 'lib/leaflet.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // weather APIs go straight to the network
  // network first so updates arrive; fall back to the cache when offline
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
