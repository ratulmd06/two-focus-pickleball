const CACHE = 'two-focus-shell-v6';
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['/icon-192.png', '/icon-512.png', '/manifest.webmanifest'])),
  );
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('two-focus-shell-') && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.origin !== location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('signin') ||
    url.pathname.includes('callback') ||
    url.pathname.includes('signout')
  )
    return;
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((r) => {
          if (r.ok && !r.redirected) {
            const clone = r.clone();
            caches.open(CACHE).then((c) => c.put('/', clone));
          }
          return r;
        })
        .catch(
          async () =>
            (await caches.match('/')) ||
            new Response('Open Two Focus online once before using it offline.', {
              headers: { 'Content-Type': 'text/plain' },
            }),
        ),
    );
    return;
  }
  if (/\.(js|css|png|svg|woff2)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then(
        (c) =>
          c ||
          fetch(event.request).then((r) => {
            if (r.ok) {
              const clone = r.clone();
              caches.open(CACHE).then((c) => c.put(event.request, clone));
            }
            return r;
          }),
      ),
    );
  }
});
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_SHELL') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const urls = ['/', ...(event.data.urls || [])].filter((u) => {
        try {
          const p = new URL(u, location.origin);
          return (
            p.origin === location.origin &&
            (p.pathname === '/' || /\.(js|css|png|svg|woff2)$/.test(p.pathname))
          );
        } catch {
          return false;
        }
      });
      await Promise.all(
        urls.map(async (url) => {
          try {
            const r = await fetch(url);
            if (r.ok && !r.redirected) await cache.put(url === '/' ? '/' : url, r);
          } catch {}
        }),
      );
    })(),
  );
});
