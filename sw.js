const CACHE_PREFIX = 'nijoogami-ats-';
const CACHE = `${CACHE_PREFIX}v19`;
const ASSETS = [
  './',
  './index.html',
  './parent.html',
  './manual.html',
  './styles.css',
  './sound.js',
  './cloud.js',
  './extras.js',
  './theory.js',
  './vocab.js',
  './data.js',
  './app.js',
  './parent.js',
  './manifest.json',
  './icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = e.request.url;
  if (
    !url.startsWith(self.location.origin) ||
    url.includes('/.netlify/functions/')
  ) {
    return;
  }
  // Network-first for HTML/JS/CSS so new deploys show up immediately, falling back to cache offline
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((hit) => {
          if (hit) return hit;
          if (e.request.mode === 'navigate') return caches.match('./index.html');
          return Response.error();
        })
      )
  );
});
