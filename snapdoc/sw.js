// SnapDoc offline shell. Caches the app's own files and the pinned OCR engine from jsDelivr. Scanned images live in
// the encrypted IndexedDB vault and never pass through here; tesseract.js keeps its language model in IndexedDB.
const CACHE = "snapdoc-v1";
const scope = new URL(self.registration.scope).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([scope, `${scope}manifest.webmanifest`, `${scope}icon.svg`])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

const cacheFirst = (req) =>
  caches.match(req).then(
    (hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }),
  );

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Exact-version OCR files never change: cache first so scanning still works offline.
  if (req.method === "GET" && /^https:\/\/cdn\.jsdelivr\.net\/npm\/(tesseract\.js@|tesseract\.js-core@|@tesseract\.js-data\/)/.test(url.href)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(scope)) return;
  if (url.pathname.startsWith(`${scope}api/`)) return; // sync is always live
  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match(scope))),
  );
});
