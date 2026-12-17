// Pages go network first, so a new version always wins; the cached copy only opens the app when you are offline.
// Only a page load may fall back to the cached start page. A failed script or style must not get the page's HTML
// instead: that stopped the app and left a dark, empty screen on a bad connection.
const CACHE = "neon-v4";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Only Neon's own files; the APIs (/api/...) and other pages always go to the network.
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(new URL("./", self.location).pathname)) return;
  // The app's own scripts and styles: open from the saved copy at once and refresh it in the background, so Neon starts
  // without waiting for the network. A new version shows from the next start.
  if (url.pathname.indexOf("/assets/") !== -1) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => {
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; });
      if (hit) { net.catch(() => {}); return hit; }
      return net;
    })));
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req).then((r) => r || (req.mode === "navigate" ? caches.match("./") : Response.error()))),
  );
});
