// Counts visits and download taps for the Aurora apps page in Primegram X's admin.
// A random code is kept in this browser; no name, number or cookie is sent, once per app per day.
(() => {
  const URL_ = "https://zvtttwmqrdmsdiwaaqoz.supabase.co/rest/v1/rpc/aurora_hit";
  const KEY = "sb_publishable_LT2jyQQzZWxGNKwdebVebA_E5OTtL9c"; // public by design
  const LIVE = /\.(vercel|netlify)\.app$/; // only the published websites are counted
  const script = document.currentScript;
  window.auroraHit = (app, kind = "visit") => {
    if (typeof window === "undefined" || !LIVE.test(location.hostname) || navigator.webdriver) return;
    try {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
      const mark = `aurora-hit:${app}:${kind}`;
      if (localStorage.getItem(mark) === today) return;
      let visitor = localStorage.getItem("aurora-vid");
      if (!visitor) localStorage.setItem("aurora-vid", (visitor = crypto.randomUUID()));
      localStorage.setItem(mark, today);
      fetch(URL_, {
        method: "POST",
        keepalive: true,
        headers: { apikey: KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ p_app: app, p_visitor: visitor, p_kind: kind }),
      }).catch(() => {});
    } catch {
      // Private browsing or an old phone: this visit simply isn't counted.
    }
  };
  if (script?.dataset.app) window.auroraHit(script.dataset.app);
})();
