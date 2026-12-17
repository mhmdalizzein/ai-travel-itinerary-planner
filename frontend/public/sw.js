/* Keeps the app itself (page, scripts, styles, icons, guides) so it opens without a
 * connection. API answers are never stored here: trips stay private to the account, and the
 * one trip a traveller chooses to keep offline lives in their own browser storage. */
const CACHE = 'itinerary-app-v1';
const scope = new URL(self.registration.scope);
const page = new URL('./', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([page, new URL('favicon.svg', scope).href]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin) return;
  if (!url.pathname.startsWith(scope.pathname) || url.pathname.startsWith(`${scope.pathname}api/`))
    return;

  // Pages: the newest from the network; the kept app page when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(page, copy));
          }
          return response;
        })
        .catch(() => caches.match(page).then((kept) => kept ?? Response.error())),
    );
    return;
  }

  // Built files have a content hash in their name, so a kept one is always right.
  const hashed = url.pathname.startsWith(`${scope.pathname}assets/`);
  event.respondWith(
    (hashed ? caches.match(request) : Promise.resolve(undefined)).then(
      (kept) =>
        kept ??
        fetch(request)
          .then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone();
              void caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => caches.match(request).then((old) => old ?? Response.error())),
    ),
  );
});
