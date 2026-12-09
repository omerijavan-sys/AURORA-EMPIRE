// Keeps Elite's own files on the phone: it opens without downloading the app again, and opens offline.
// Pages are fetched fresh when online (so updates arrive); the hashed app files never change, so they come from the phone.
const CACHE = "elite-shell-v1";
// On install, save the page and the app files it names, so the very next start works offline.
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const page = await fetch("./", { cache: "no-cache" });
    const html = await page.clone().text();
    const files = [], re = /(?:src|href)="([^"]*\/assets\/[^"]+)"/g; // a loop, not matchAll: older phones
    for (let m; (m = re.exec(html));) files.push(m[1]);
    await c.put("./", page);
    await c.addAll(["./favicon.svg", ...files]);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // Primegram X's server and photos: never touched
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put("./", copy)); return res; })
      .catch(() => caches.match("./")));
    return;
  }
  if (url.pathname.includes("/assets/")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
