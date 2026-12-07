const cacheName = 'arena-shell-v1'
const shell = ['/', '/arena.svg', '/manifest.webmanifest']
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(cacheName)
  const page = await fetch('/', {cache:'reload'})
  if (!page.ok) throw new Error('Interface indisponível.')
  const html = await page.clone().text()
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
  await cache.addAll([...shell,...assets])
  await self.skipWaiting()
})()))
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith('arena-shell-') && name !== cacheName).map((name) => caches.delete(name)))
  await self.clients.claim()
})()))
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_ASSETS' || !Array.isArray(event.data.urls)) return
  const urls = event.data.urls.map((value) => new URL(value,self.location.origin))
    .filter((url) => url.origin === self.location.origin && url.pathname.startsWith('/assets/'))
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(urls)))
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || event.request.method !== 'GET' || url.pathname.startsWith('/socket.io')) return
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then(async (response) => {
      if (response.ok) await (await caches.open(cacheName)).put('/',response.clone())
      return response
    }).catch(() => caches.match('/')))
  } else if (url.pathname.startsWith('/assets/') || shell.includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then(async (cached) => {
      if (cached) return cached
      const response = await fetch(event.request)
      if (response.ok) await (await caches.open(cacheName)).put(event.request,response.clone())
      return response
    }))
  }
})
