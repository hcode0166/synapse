'use strict';
// Service Worker حداقلی PWA — نسخه باندل‌شده (Phase 9)
// فقط پوسته و فایل‌های استاتیک باندل‌شده را کش می‌کند؛ API هرگز کش نمی‌شود.
const CACHE = 'hosp-v41-calm-theme';
const SHELL = [
  '/synapse/',
  '/synapse/index.html',
  '/synapse/manifest.json',
  '/synapse/js/base-path.js',
  '/synapse/fonts/Vazirmatn-Variable.woff2',
];
const NETWORK_FIRST = [
  /^\/synapse\/?$/,
  /^\/synapse\/.*\.html$/,
  /^\/$/,
  /^\/.*\.html$/,
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL).catch((err) => console.warn('[SW] precache partial fail:', err)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e && e.data && e.data.type === 'CLEAR_SHELL') {
    e.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/synapse/api/')) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (e.request.method !== 'GET') return;

  if (NETWORK_FIRST.some((rx) => rx.test(url.pathname))) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(e.request).then((hit) => hit || caches.match('/synapse/index.html')))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => {
      if (e.request.destination === 'document') return caches.match('/synapse/index.html');
      return new Response('یافت نشد', { status: 404, statusText: 'Not Found', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }))
  );
});
