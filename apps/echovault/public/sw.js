// EchoVault offline shell. Caches the app's own files only. Recordings live in IndexedDB and never pass through here;
// the Whisper model is cached separately by transformers.js (Cache Storage "transformers-cache").
const CACHE = "echovault-v2";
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

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // The pinned transformers.js build from jsDelivr never changes for a given version: cache first, so the
  // transcription engine still starts offline (the model weights are cached separately by transformers.js).
  if (req.method === "GET" && url.href.startsWith("https://cdn.jsdelivr.net/npm/@huggingface/transformers@")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(scope)) return;
  // The notes and sync APIs are always live.
  if (url.pathname.startsWith(`${scope}api/`)) return;

  // Hashed build assets never change: cache first.
  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Pages and everything else: network first, fall back to cache when offline.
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
