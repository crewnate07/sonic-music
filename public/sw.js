// Lightweight network-first Service Worker so Sonic qualifies as an installable PWA
// without ever serving stale API data or breaking live audio streams.
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  // Pass straight through to network so streams, APIs, and fresh deploys always stay current
  event.respondWith(fetch(event.request))
})
