// Lets Auri's website open without a connection, so downloaded films can be watched.
// Only Auri's own files are kept. Pages and lists always come from the network first, so a new version shows at once.
const CACHE = 'auri-app-1'
const HOME = new URL('./', self.location).href
const filesIn = (html) => [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+|[^"]*favicon\.svg)"/g)].map((m) => new URL(m[1], HOME).href)

/** Keeps the page together with the files it names, and drops those of older versions. */
async function keepHome(res) {
  const cache = await caches.open(CACHE)
  const files = filesIn(await res.clone().text())
  if (!files.length) return
  const missing = []
  for (const f of files) if (!(await cache.match(f))) missing.push(f)
  await cache.addAll(missing) // all or nothing: the old page stays whole if one can't be fetched
  await cache.put(HOME, res)
  for (const r of await cache.keys()) if (r.url.includes('/assets/') && !files.includes(r.url)) await cache.delete(r)
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await keepHome(await fetch(HOME, { cache: 'no-cache' }))
    for (const f of ['classics.json', 'shared-films.json']) await (await caches.open(CACHE)).add(new URL(f, HOME).href).catch(() => {})
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('auri-app-') && k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return
  if (request.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(request)
        if (res.ok) e.waitUntil(keepHome(res.clone()).catch(() => {}))
        return res
      } catch (err) { const kept = await caches.match(HOME); if (kept) return kept; throw err }
    })())
  } else if (request.url.includes('/assets/')) {
    e.respondWith(caches.match(request.url).then((kept) => kept ?? fetch(request))) // their names change with their content
  } else if (/\.(?:json|svg)$/.test(new URL(request.url).pathname)) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const res = await fetch(request)
        if (res.ok) e.waitUntil(cache.put(request.url, res.clone()))
        return res
      } catch (err) { const kept = await cache.match(request.url); if (kept) return kept; throw err }
    })())
  }
})
