// Sonic PWA Service Worker — Force-Fresh Network-Only Strategy (v2)
// Immediately activates, purges any legacy caches, and never serves stale HTML/JS/API responses.
const SW_VERSION = 'sonic-sw-v2'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  // Bypass cache completely for navigations, version checks, and live endpoints
  if (event.request.mode === 'navigate' || event.request.url.includes('/version.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }))
    return
  }
  event.respondWith(fetch(event.request))
})
