// Keeps the whole game on the phone so it opens fast, and works with no network.
const CACHE = "aurora-dare-cce98c3aa8cb";
const FILES = ["/dare/_next/static/3XkWw-Z3uUZaJ5uDkgEEB/_buildManifest.js","/dare/_next/static/3XkWw-Z3uUZaJ5uDkgEEB/_clientMiddlewareManifest.js","/dare/_next/static/3XkWw-Z3uUZaJ5uDkgEEB/_ssgManifest.js","/dare/_next/static/chunks/06gj7r7o_972f.js","/dare/_next/static/chunks/0cz1d0mv5g_q7.js","/dare/_next/static/chunks/0du-mdhghi-dn.js","/dare/_next/static/chunks/0qbfmm4xwloc2.css","/dare/_next/static/chunks/1--cf5zd39hoo.js","/dare/_next/static/chunks/14zj5o2witx8h.js","/dare/_next/static/chunks/16c9snt0jp1z-.js","/dare/_next/static/chunks/16h7b8s6s50p8.js","/dare/_next/static/chunks/1d321yym628fd.js","/dare/_next/static/chunks/2bnf54dofhj05.js","/dare/_next/static/chunks/2bq_fzl7vz9dt.js","/dare/_next/static/chunks/2csurm6x_5sy9.js","/dare/_next/static/chunks/2n4chsmq6uolk.js","/dare/_next/static/chunks/2ze2nb3mifzy-.js","/dare/_next/static/chunks/3_i_-feaakf58.js","/dare/_next/static/chunks/35qmt9snn3zp_.js","/dare/_next/static/chunks/39jqd2rh8qqix.js","/dare/_next/static/chunks/3msutdyme879f.js","/dare/_next/static/chunks/3pbdul39rdpmu.js","/dare/_next/static/chunks/turbopack-2mu97wkvsdj1s.js","/dare/_next/static/media/bungee-latin-400-normal.35r54sju92ntn.woff2","/dare/icons/icon-192.png","/dare/","/dare/manifest.webmanifest"];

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
        const kept = () => caches.match("/dare/").then((hit) => hit && resolve(hit));
        const slow = setTimeout(kept, 2500);
        fetch(request)
          .then((response) => {
            clearTimeout(slow);
            resolve(response);
          })
          .catch(() => {
            clearTimeout(slow);
            caches.match("/dare/").then((hit) => resolve(hit || Response.error()));
          });
      }),
    );
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
