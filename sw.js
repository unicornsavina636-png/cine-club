const CACHE = 'cine-club-v58';
const CORE_ASSETS = [
  '/', '/index.html', '/style.css', '/style.css?v=58',
  '/app.js', '/app.js?v=58',
  '/public/manifest.webmanifest', '/public/icon.svg', '/public/cine-cat.webp'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE_ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('cine-club-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function trimCache(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > limit) await Promise.all(keys.slice(0, keys.length - limit).map(key => cache.delete(key)));
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Cache TMDB posters fetched through our own proxy.
  if (url.origin === self.location.origin && url.pathname === '/api/poster') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE + '-images');
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
          await trimCache(CACHE + '-images', 160);
        }
        return response;
      } catch (_) {
        return cached || new Response('', { status: 504, statusText: 'Offline image unavailable' });
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // API data uses network-first so fresh results win, with an offline fallback
  // for films and collections that were opened while connected.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE + '-api');
      try {
        const response = await fetch(request);
        if (response.ok && response.type !== 'opaque') {
          await cache.put(request, response.clone());
          await trimCache(CACHE + '-api', 100);
        }
        return response;
      } catch (_) {
        const cached = await cache.match(request);
        return cached || new Response(JSON.stringify({ error: 'Нет подключения. Эти данные ещё не сохранены на устройстве.' }), {
          status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    })());
    return;
  }

  const isNavigation = request.mode === 'navigate';
  const isCoreAsset = ['/', '/index.html', '/app.js', '/style.css', '/public/manifest.webmanifest', '/public/icon.svg', '/public/cine-cat.webp'].includes(url.pathname);
  if (isNavigation || isCoreAsset) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) {
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
          if (isNavigation) cache.put('/index.html', response.clone());
        }
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE);
        return (await cache.match(request)) ||
          (isNavigation ? await cache.match('/index.html') : null) ||
          (await cache.match(url.pathname)) ||
          new Response('CINÉ CLUB пока недоступен офлайн. Открой приложение с интернетом хотя бы один раз.', {
            status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
      }
    })());
  }
});
