// Aurora Chat service worker: shows push notifications and opens the right chat when one is tapped.
// Scope is /chat/. It does no caching, so a new build always loads fresh.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const PRIMEGRAM = "https://www.primegramx.co.ke";

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  // Primegram's own alerts use paths like /messages; send those to Primegram.
  const url = /^https?:\/\//.test(data.url || "") ? data.url : PRIMEGRAM + (data.url || "/");
  const conv = new URL(url).searchParams.get("c");
  event.waitUntil(
    (async () => {
      // Skip the alert when that chat is already open and in front.
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (conv && wins.some((w) => w.focused && w.url.includes("/chat") && w.url.includes(conv))) return;
      await self.registration.showNotification(data.title || "Aurora Chat", {
        body: data.body || "",
        icon: "/chat/favicon.svg",
        badge: "/chat/favicon.svg",
        tag: conv ? `chat-${conv}` : undefined,
        renotify: !!conv,
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/chat/";
  event.waitUntil(
    (async () => {
      const target = new URL(url, self.location.origin);
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (target.origin === self.location.origin) {
        for (const w of wins) {
          if (new URL(w.url).pathname.startsWith("/chat")) {
            await w.focus();
            w.postMessage({ type: "open-chat", id: target.searchParams.get("c") });
            return;
          }
        }
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
