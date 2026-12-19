// The build supplies VERSION and SHELL. Only the application and the labeled
// example can work offline. Never substitute a previous response for a scan.
const prefix = 'currency-pilot-shell-' + self.registration.scope + '-'
const current = prefix + VERSION
const base = self.registration.scope
const known = new Set(SHELL.map((path) => new URL(path, base).href))
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      await cache.addAll([...known].map((url) => new Request(url, { cache: 'reload', credentials: 'omit' })))
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names
          .filter((name) => name.startsWith(prefix) && name !== current)
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  const clean = url.origin + url.pathname
  if (!known.has(clean)) return
  event.respondWith(
    (async () => {
      try {
        const cached = await (await caches.open(current)).match(clean)
        if (cached) return cached
      } catch {
        /* Storage might have been evicted. */
      }
      return fetch(request)
    })(),
  )
})
