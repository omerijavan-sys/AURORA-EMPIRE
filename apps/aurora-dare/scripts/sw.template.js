// Keeps the whole game on the phone so it opens fast, and works with no network.
const CACHE = "aurora-dare-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("aurora-dare-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Newest page when the network answers quickly, the kept one when it does not.
    event.respondWith(
      new Promise((resolve) => {
        const kept = () => caches.match("__BASE__/").then((hit) => hit && resolve(hit));
        const slow = setTimeout(kept, 2500);
        fetch(request)
          .then((response) => {
            clearTimeout(slow);
            resolve(response);
          })
          .catch(() => {
            clearTimeout(slow);
            caches.match("__BASE__/").then((hit) => resolve(hit || Response.error()));
          });
      }),
    );
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
