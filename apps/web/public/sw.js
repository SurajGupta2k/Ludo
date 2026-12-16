/* Ludo Magic Rooms service worker (working title).
   Strategy:
   - Navigations: network-first, fall back to the cached app shell offline.
   - Static assets (JS/CSS/images/fonts/manifest): cache-first, then network
     and store a copy for next time.
   - Never cache API calls or Socket.IO traffic: game state must always be live. */
const CACHE = 'ludo-magic-rooms-v1';
const PRECACHE = ['/', '/manifest.webmanifest', '/icon.svg', '/og-image.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isLiveTraffic(url) {
  return (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    url.pathname === '/health'
  );
}

function isStaticAsset(url) {
  return /\.(?:js|css|svg|png|jpg|jpeg|webp|gif|ico|woff2?|ttf|webmanifest)$/.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Live game traffic and cross-origin requests (e.g. the socket server on
  // another port) always go straight to the network, uncached.
  if (url.origin !== self.location.origin || isLiveTraffic(url)) return;

  // Page navigations: network-first so players always get the latest build,
  // with the cached shell as an offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Static assets: cache-first for instant loads.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
