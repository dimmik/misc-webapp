// Service worker «Скорочтения»: пока есть сеть — свежие файлы, без сети — из кэша.
// Номер версии совпадает с js/version.js (проверяется тестом).
const CACHE = 'speedread-1.0.0';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest',
  'js/main.js', 'js/reader.js', 'js/fb2.js', 'js/zip.js', 'js/text.js', 'js/speed.js', 'js/shake.js',
  'js/store.js', 'js/demo.js', 'js/version.js',
  'fonts/tinos-cyrillic.woff2', 'fonts/tinos-latin.woff2', 'fonts/jost-cyrillic.woff2', 'fonts/jost-latin.woff2', 'fonts/LICENSE.txt',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('speedread-') && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
