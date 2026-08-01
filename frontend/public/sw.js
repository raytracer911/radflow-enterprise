const CACHE_NAME = 'radflow-enterprise-v1';
const ASSETS = [
  '/',
  '/login',
  '/dashboard',
  '/emergency',
  '/scheduler',
  '/staff',
  '/assignments',
  '/favicon.ico',
  '/manifest.json',
  '/icon-192x192.png',
  '/icon-512x512.png',
];

// 1. Service Worker Installation: Static Pre-caching
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[PWA SW] Pre-caching structural shell assets...');
      return cache.addAll(ASSETS);
    })
  );
  self.skipWaiting();
});

// 2. Service Worker Activation: Cache Pruning
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[PWA SW] Pruning outdated cache:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// 3. Service Worker Fetch Interceptor
self.addEventListener('fetch', (event) => {
  // Only process GET requests
  if (event.request.method !== 'GET') {
    return;
  }

  // Prevent handling non-HTTP/HTTPS requests (like chrome-extension://, data:, etc.)
  if (!event.request.url.startsWith('http')) {
    return;
  }

  const url = new URL(event.request.url);

  // A. Stale-While-Revalidate caching for static data queries (e.g. departments, qualifications)
  const isStaticDataQuery = 
    url.pathname.includes('/departments') || 
    url.pathname.includes('/qualifications');

  if (isStaticDataQuery) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(event.request).then((cachedResponse) => {
          const fetchPromise = fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(event.request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch((err) => {
              console.warn('[PWA SW] Stale-While-Revalidate fetch failed (using fallback cache):', err);
              return cachedResponse;
            });
          return cachedResponse || fetchPromise;
        });
      })
    );
    return;
  }

  // B. Cache-First caching for static assets: global scripts, styles, fonts, icons
  const isStaticAsset =
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.woff') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.includes('/_next/static/') ||
    url.pathname.includes('/_next/image') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.ico');

  if (isStaticAsset) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request).then((networkResponse) => {
          if (!networkResponse || networkResponse.status !== 200) {
            return networkResponse;
          }
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return networkResponse;
        });
      })
    );
    return;
  }

  // C. Default: Network First (or bypass) for operational queries
  // Don't cache dynamic transaction logs like assignments, notifications, or emergency updates,
  // but catch navigates so offline mode loads page frames
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => {
        return caches.match('/').then((response) => {
          return response || caches.match('/login');
        });
      })
    );
  }
});
