// Go Sensei AI — Service Worker
// Network-first for navigations (always fresh when online, works offline via cache),
// stale-while-revalidate for static assets. Never caches /api/* (dynamic data).

const CACHE = 'go-sensei-v2'
const PRECACHE = [
  '/',
  '/offline',
  '/icon-192.svg',
  '/icon-512.svg',
  '/icon-maskable.svg',
]

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE).catch(() => {})).then(() => {})
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

function isStatic(url) {
  return (
    url.pathname.startsWith('/_next/static') ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf|css|js)$/i.test(url.pathname)
  )
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, '/offline'))
  } else if (isStatic(url)) {
    event.respondWith(staleWhileRevalidate(req))
  } else {
    event.respondWith(networkFirst(req, null))
  }
})

async function networkFirst(req, fallback) {
  try {
    const res = await fetch(req)
    if (res && res.status === 200 && res.type === 'basic') {
      const copy = res.clone()
      caches.open(CACHE).then((c) => c.put(req, copy))
    }
    return res
  } catch (e) {
    const cached = await caches.match(req)
    if (cached) return cached
    if (fallback) {
      const f = await caches.match(fallback)
      if (f) return f
    }
    throw e
  }
}

async function staleWhileRevalidate(req) {
  const cached = await caches.match(req)
  const fetchPromise = fetch(req)
    .then((res) => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(req, copy))
      }
      return res
    })
    .catch(() => cached)
  return cached || fetchPromise
}
