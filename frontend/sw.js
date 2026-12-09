
const CACHE = 'valelove-v5';

const FILES = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(FILES))
  );

  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE)
          .map(key => caches.delete(key))
      )
    )
  );

  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  if (
    url.origin !== self.location.origin ||
    event.request.method !== 'GET'
  ) return;

  event.respondWith(
    fetch(event.request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
      }

      return response;
    }).catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload;
    try {
      if (!event.data) throw new Error('Push sem payload.');
      payload = event.data.json();
    } catch (error) {
      console.error('Push do ValeLove ignorado: payload inválido.', error);
      return;
    }

    if (
      !payload ||
      typeof payload.title !== 'string' ||
      !payload.title.trim() ||
      typeof payload.body !== 'string' ||
      !payload.body.trim()
    ) {
      console.error('Push do ValeLove ignorado: título ou mensagem ausente.');
      return;
    }

    let target = new URL(payload.url || './', self.registration.scope);
    if (target.origin !== self.location.origin) {
      target = new URL('./', self.registration.scope);
    }

    try {
      await self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: './icons/icon-192.png',
        image: './icons/icon-512.png',
        badge: './icons/icon-192.png',
        tag: payload.tag || `valelove-${Date.now()}`,
        data: { url: target.href }
      });
    } catch (error) {
      console.error('Não foi possível exibir o push do ValeLove.', error);
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    let target = new URL(event.notification.data?.url || './', self.registration.scope);
    if (target.origin !== self.location.origin) {
      target = new URL('./', self.registration.scope);
    }

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      await client.navigate(target.href);
      return client.focus();
    }

    return self.clients.openWindow(target.href);
  })());
});
