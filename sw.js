const CACHE = 'nijoogami-ats-v10';
const ASSETS = [
  './',
  './index.html',
  './parent.html',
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
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = e.request.url;
  // Never cache Firebase Auth / Firestore / Netlify Functions requests
  if (
    url.includes('googleapis.com') ||
    url.includes('firebase') ||
    url.includes('gstatic.com') ||
    url.includes('/.netlify/functions/')
  ) {
    return;
  }
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).catch(() => caches.match('./index.html')))
  );
});
