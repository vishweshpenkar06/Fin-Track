const CACHE = 'fintrack-shell-v2'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      for (const path of ['/', '/expenses', '/budgets']) {
        try {
          await cache.add(path)
        } catch {
          // Unauthenticated or unavailable pages are skipped.
        }
      }
    })
  )
})

self.addEventListener('activate', (event) => {
  // Sprint 06: purge caches from older versions so stale shells never linger.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(async () => {
          return (
            (await caches.match(request)) ||
            (await caches.match('/expenses')) ||
            (await caches.match('/')) ||
            Response.error()
          )
        })
    )
    return
  }

  if (
    url.pathname.startsWith('/_next/static/') ||
    /\.(css|js|png|jpg|jpeg|svg|gif|webp|woff2?)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              caches.open(CACHE).then((cache) => cache.put(request, copy))
            }
            return response
          })
      )
    )
  }
})
