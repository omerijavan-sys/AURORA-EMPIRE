/**
 * Aurora Browser's page service. Three jobs, all read-only:
 *   info   - fetch one public web page and send back its readable text, picture, trackers, and whether it may be shown in a frame
 *   search - web results for a question
 *   feed   - headlines for the start page (a short fixed list of sources)
 * It is not a proxy: it never sends back a page's own HTML, scripts or cookies, and it refuses private, local and non-web addresses.
 * Deploy with verify_jwt = false (the app is a static site).
 */
import { embedVerdict, extract, parseBing, parseBingRss, parseFeed, parseMojeek, parseSearch } from "./extract.ts";
import type { Hit } from "./extract.ts";

const STOP = new Set(["the", "and", "for", "with", "how", "what", "who", "why", "when", "where", "are", "was", "does", "can", "you", "your", "from", "about", "this", "that"]);
/** A search engine that is blocking us tends to answer with unrelated pages. Keep an answer only if it talks about the question. */
export function relevant(q: string, hits: Hit[]): boolean {
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w));
  if (!words.length || !hits.length) return hits.length > 0;
  const need = words.length <= 2 ? words.length : Math.ceil(words.length * 0.5);
  const good = hits.filter((h) => { const t = `${h.title} ${h.snippet} ${h.url}`.toLowerCase(); return words.filter((w) => t.includes(w)).length >= need; }).length;
  return good >= Math.min(3, hits.length) && good / hits.length >= 0.3;
}
const parseWiki = (text: string): Hit[] => {
  try {
    const data = JSON.parse(text);
    return (data?.query?.search ?? []).slice(0, 8).map((x: { title: string; snippet: string }) => ({
      title: String(x.title).slice(0, 160),
      url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(String(x.title).replace(/ /g, "_")),
      snippet: String(x.snippet).replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").slice(0, 280),
      host: "en.wikipedia.org",
    }));
  } catch { return []; }
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const UA = "Mozilla/5.0 (compatible; AuroraBrowser/1.0; +https://aurora-empire.vercel.app/browser/)";
const MAX_BYTES = 1_500_000;
const FEEDS: Record<string, { name: string; url: string }[]> = {
  tech: [{ name: "Hacker News", url: "https://hnrss.org/frontpage?count=8" }, { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" }],
  sports: [{ name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" }, { name: "BBC Football", url: "https://feeds.bbci.co.uk/sport/football/rss.xml" }],
  world: [{ name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" }],
};

// ---- be careful what we fetch ----
const ipv4Private = (ip: string): boolean => {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
};
const ipv6Private = (ip: string): boolean => {
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (mapped) return ipv4Private(mapped[1]);
  return /^(fc|fd|fe[89ab])/.test(v) || v.startsWith("ff");
};
async function checkTarget(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only web addresses can be opened.");
  if (u.username || u.password) throw new Error("Addresses with a password in them are not opened.");
  const port = u.port || (u.protocol === "https:" ? "443" : "80");
  if (!["80", "443", "8080", "8443"].includes(port)) throw new Error("That port is not allowed.");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan") || !host.includes(".") && !host.includes(":")) {
    throw new Error("Local addresses are not opened.");
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) { if (ipv4Private(host)) throw new Error("Private addresses are not opened."); return u; }
  if (host.includes(":")) { if (ipv6Private(host)) throw new Error("Private addresses are not opened."); return u; }
  try {
    const [a, aaaa] = await Promise.all([
      Deno.resolveDns(host, "A").catch(() => [] as string[]),
      Deno.resolveDns(host, "AAAA").catch(() => [] as string[]),
    ]);
    if (a.some(ipv4Private) || aaaa.some(ipv6Private)) throw new Error("Private addresses are not opened.");
  } catch (e) { if (e instanceof Error && /not opened/.test(e.message)) throw e; }
  return u;
}

async function fetchPage(start: string): Promise<{ res: Response; url: string }> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    const u = await checkTarget(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(u.href, { redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5", "Accept-Language": "en,sw;q=0.8" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location")!, u).href;
        await res.body?.cancel();
        continue;
      }
      return { res, url: u.href };
    } finally { clearTimeout(timer); }
  }
  throw new Error("That page redirected too many times.");
}

async function readCapped(res: Response): Promise<string> {
  const type = res.headers.get("content-type") ?? "";
  const charset = /charset=([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = []; let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value); size += value.length;
  }
  try { await reader.cancel(); } catch { /* already finished */ }
  const all = new Uint8Array(size); let at = 0;
  for (const c of chunks) { all.set(c.subarray(0, Math.min(c.length, size - at)), at); at += c.length; }
  try { return new TextDecoder(charset).decode(all); } catch { return new TextDecoder().decode(all); }
}

// ---- a gentle limit per caller (resets whenever the function restarts) ----
const hits = new Map<string, number[]>();
const slow = (who: string): boolean => {
  const now = Date.now(); const list = (hits.get(who) ?? []).filter((t) => now - t < 60_000);
  list.push(now); hits.set(who, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 45;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora Browser." }, 405);
  try {
    const who = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    if (slow(who)) return json({ error: "You are going a bit fast. Try again in a few seconds." }, 429);
    const raw = await req.text();
    if (raw.length > 4000) return json({ error: "That request is too big." }, 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { return json({ error: "That request didn't arrive whole." }, 400); }

    if (body.action === "info") {
      const target = typeof body.url === "string" ? body.url.trim() : "";
      if (!target || target.length > 2000) return json({ error: "Type a web address." }, 400);
      let got;
      try { got = await fetchPage(target); } catch (e) {
        const say = e instanceof Error && /allowed|opened|redirected|Only/.test(e.message) ? e.message : "Aurora could not reach that page.";
        return json({ ok: false, error: say }, 200);
      }
      const { res, url } = got;
      const type = res.headers.get("content-type") ?? "";
      const verdict = embedVerdict(res.headers, url);
      const base = { ok: true, url, status: res.status, contentType: type.split(";")[0], embeddable: verdict.embeddable, embedReason: verdict.reason };
      if (!/html|xml/i.test(type)) { await res.body?.cancel(); return json({ ...base, title: "", description: "", siteName: "", image: "", favicon: "", themeColor: "", lang: "", blocks: [], text: "", words: 0, trackers: [], scriptsRemoved: 0 }); }
      const html = await readCapped(res);
      const out = extract(html, url);
      return json({ ...base, ...out });
    }

    if (body.action === "search") {
      const q = typeof body.q === "string" ? body.q.trim().slice(0, 200) : "";
      if (!q) return json({ error: "Type something to search for." }, 400);
      const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
      const engines: { name: string; url: string; parse: (h: string) => ReturnType<typeof parseSearch> }[] = [
        { name: "bing-rss", url: `https://www.bing.com/search?format=rss&count=10&mkt=en-US&setlang=en-US&cc=US&q=${encodeURIComponent(q)}`, parse: parseBingRss },
        { name: "duckduckgo", url: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, parse: parseSearch },
        { name: "bing", url: `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=en`, parse: parseBing },
        { name: "mojeek", url: `https://www.mojeek.com/search?q=${encodeURIComponent(q)}`, parse: parseMojeek },
        { name: "wikipedia", url: `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=8&format=json&srsearch=${encodeURIComponent(q)}`, parse: parseWiki },
      ];
      const only = typeof body.engine === "string" ? body.engine : "";
      const tried: { engine: string; status: number; results: number; relevant?: boolean }[] = [];
      for (const e of engines) {
        if (only && e.name !== only) continue;
        const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 6000);
        try {
          const r = await fetch(e.url, { headers: { "User-Agent": BROWSER, "Accept-Language": "en", Accept: "text/html" }, signal: ctrl.signal });
          const html = r.ok ? await r.text() : "";
          const results = e.parse(html);
          const ok = relevant(q, results);
          tried.push({ engine: e.name, status: r.status, results: results.length, relevant: ok });
          if (ok) return json({ ok: true, q, engine: e.name, results });
        } catch { tried.push({ engine: e.name, status: 0, results: 0 }); } finally { clearTimeout(timer); }
      }
      return json({ ok: true, q, results: [], tried });
    }

    if (body.action === "suggest") {
      const q = typeof body.q === "string" ? body.q.trim().slice(0, 100) : "";
      if (!q) return json({ ok: true, items: [] });
      const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 2500);
      try {
        const r = await fetch(`https://api.bing.com/osjson.aspx?query=${encodeURIComponent(q)}`, { headers: { "User-Agent": UA }, signal: ctrl.signal });
        const data = r.ok ? await r.json() : [];
        const items = Array.isArray(data?.[1]) ? data[1].filter((x: unknown) => typeof x === "string").slice(0, 6) : [];
        return json({ ok: true, items });
      } catch { return json({ ok: true, items: [] }); } finally { clearTimeout(timer); }
    }

    if (body.action === "feed") {
      const list = FEEDS[typeof body.feed === "string" ? body.feed : ""];
      if (!list) return json({ error: "Unknown feed." }, 400);
      const all = await Promise.all(list.map(async (f) => {
        try {
          const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 6000);
          const r = await fetch(f.url, { headers: { "User-Agent": UA }, signal: ctrl.signal }); clearTimeout(timer);
          return r.ok ? parseFeed(await r.text(), f.name, 6) : [];
        } catch { return []; }
      }));
      // take turns between sources so one does not crowd out the other
      const items: ReturnType<typeof parseFeed> = [];
      for (let i = 0; items.length < 8 && all.some((a) => a[i]); i++) for (const a of all) if (a[i] && items.length < 8) items.push(a[i]);
      return json({ ok: true, items });
    }
    return json({ error: "Unknown request." }, 400);
  } catch (e) {
    console.error("browser page error:", e instanceof Error ? e.message : e);
    return json({ error: "Aurora Browser's page service is unavailable right now." }, 500);
  }
});
