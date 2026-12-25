// Neon opens from the saved copy on the phone (and refreshes it in the background), so it starts without waiting for the
// network; a new version shows from the next start. Only a page load may fall back to the cached start page. A failed
// script or style must not get the page's HTML instead: that stopped the app and left a dark, empty screen.
const CACHE = "neon-v10";
// Save the app's own files at install, so the next start opens from the phone with no waiting for the network.
const CORE = ["./", "./boot.js", "./signin.js", "./welcome.js", "./icon-192.png", "./next.css", "/aurora/orb-core.webp", "/aurora/orb-rim.webp", "./assets/index-aurora15.js", "./assets/index-DA4gHAES.css"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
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
  // Pages and the small scripts: open from the saved copy at once and refresh it in the background (a new version shows
  // from the next start). Only if nothing is saved yet does the page wait for the network.
  e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; });
    if (hit) { net.catch(() => {}); return hit; }
    return net.catch(() => (req.mode === "navigate" ? c.match("./") : null) || Response.error());
  })));
});
