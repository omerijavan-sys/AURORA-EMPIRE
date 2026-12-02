/**
 * Turns a page's HTML into the few things Aurora Browser needs: a title, a picture, readable blocks of text, and a list of trackers.
 * No dependencies, so the same file runs in the edge function and in the tests.
 */
export type Block = { t: "h1" | "h2" | "h3" | "p" | "li" | "q" | "pre"; x: string };
export interface Extracted {
  title: string; description: string; siteName: string; image: string; favicon: string; themeColor: string; lang: string;
  blocks: Block[]; text: string; words: number; trackers: string[]; scriptsRemoved: number;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", middot: "·", bull: "•", laquo: "«", raquo: "»" };
export const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
const squash = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();

/** Domains that exist to follow people around. */
export const TRACKERS = [
  "googletagmanager.com", "google-analytics.com", "doubleclick.net", "googlesyndication.com", "googleadservices.com", "connect.facebook.net",
  "facebook.com/tr", "hotjar.com", "segment.com", "segment.io", "mixpanel.com", "criteo.com", "taboola.com", "outbrain.com", "adnxs.com",
  "scorecardresearch.com", "quantserve.com", "clarity.ms", "amplitude.com", "analytics.tiktok.com", "sc-static.net", "snap.licdn.com",
  "ads-twitter.com", "ct.pinterest.com", "adsrvr.org", "rubiconproject.com", "pubmatic.com", "openx.net", "amazon-adsystem.com", "chartbeat.com",
  "newrelic.com", "fullstory.com", "mouseflow.com", "yandex.ru/metrika", "bat.bing.com", "optimizely.com", "branch.io", "adjust.com",
];

const attr = (tag: string, name: string): string => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? "") : "";
};
const resolve = (u: string, base: string): string => {
  if (!u) return "";
  try { const r = new URL(u, base); return r.protocol === "http:" || r.protocol === "https:" ? r.href : ""; } catch { return ""; }
};
const metas = (html: string): Map<string, string> => {
  const out = new Map<string, string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], "property") || attr(m[0], "name") || attr(m[0], "itemprop")).toLowerCase();
    const val = attr(m[0], "content");
    if (key && val && !out.has(key)) out.set(key, val);
  }
  return out;
};

export function findTrackers(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/\b(?:src|href|data-src)\s*=\s*["']?(?:https?:)?\/\/([^"'\s>]+)/gi)) {
    const u = m[1].toLowerCase();
    for (const t of TRACKERS) if (u.includes(t)) { found.add(t.split("/")[0]); break; }
  }
  return [...found].sort();
}

/** The most likely article container, or the whole body. */
function container(html: string): string {
  const longest = (re: RegExp) => { let best = ""; for (const m of html.matchAll(re)) if (m[0].length > best.length) best = m[0]; return best; };
  const article = longest(/<article\b[\s\S]*?<\/article>/gi);
  if (article.length > 600) return article;
  const main = longest(/<main\b[\s\S]*?<\/main>/gi);
  if (main.length > 600) return main;
  const body = /<body\b[\s\S]*<\/body>/i.exec(html);
  return body ? body[0] : html;
}

export function extract(html: string, base: string): Extracted {
  const head = html.slice(0, 200_000);
  const meta = metas(head);
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  const title = squash(meta.get("og:title") || meta.get("twitter:title") || (titleTag ? titleTag[1] : "")).slice(0, 200);
  const links = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /\brel\s*=\s*["']?[^"'>]*\bicon\b/i.test(t));
  const pick = links.find((t) => /apple-touch-icon/i.test(attr(t, "rel"))) ?? links.find((t) => /\b(shortcut )?icon\b/i.test(attr(t, "rel"))) ?? links[0];
  const lang = (/<html\b[^>]*>/i.exec(head)?.[0] ?? "");
  const theme = meta.get("theme-color") ?? "";

  const trackers = findTrackers(html);
  const scriptsRemoved = (html.match(/<script\b/gi) ?? []).length;

  let work = html.replace(/<!--[\s\S]*?-->/g, " ");
  work = work.replace(/<(script|style|noscript|svg|template|iframe|object|embed|form|select|nav|footer|aside|dialog|button)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const area = container(work);

  const blocks: Block[] = [];
  const seen = new Set<string>();
  const re = /<(h1|h2|h3|p|li|blockquote|pre)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
  for (const m of area.matchAll(re)) {
    const tag = m[1].toLowerCase();
    const text = squash(m[2]);
    if (!text) continue;
    const min = tag === "p" ? 30 : tag === "li" ? 18 : tag === "blockquote" ? 20 : 3;
    if (text.length < min || seen.has(text)) continue;
    seen.add(text);
    blocks.push({ t: tag === "blockquote" ? "q" : (tag as Block["t"]), x: text.slice(0, tag === "pre" ? 2000 : 1500) });
    if (blocks.length >= 260) break;
  }
  if (blocks.filter((b) => b.t === "p").length < 2) {
    // a page with no real paragraphs: fall back to its plain text, cut into readable pieces
    const plain = squash(area);
    for (const piece of plain.match(/[^.!?]{40,400}[.!?]/g) ?? []) {
      const x = piece.trim();
      if (!seen.has(x)) { seen.add(x); blocks.push({ t: "p", x }); }
      if (blocks.length >= 120) break;
    }
  }
  let text = ""; let words = 0;
  for (const b of blocks) {
    words += b.x.split(/\s+/).length;
    if (text.length < 14_000) text += (text ? "\n" : "") + b.x;
  }
  return {
    title,
    description: squash(meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || "").slice(0, 400),
    siteName: squash(meta.get("og:site_name") || meta.get("application-name") || "").slice(0, 80),
    image: resolve(meta.get("og:image") || meta.get("twitter:image") || "", base),
    favicon: pick ? resolve(attr(pick, "href"), base) : "",
    themeColor: /^#[0-9a-f]{3,8}$/i.test(theme) ? theme : "",
    lang: attr(lang, "lang").slice(0, 12),
    blocks, text: text.slice(0, 14_000), words, trackers, scriptsRemoved,
  };
}

/** Can another site show this page inside a frame? Reads the two headers that decide it. */
export function embedVerdict(headers: { get(name: string): string | null }, finalUrl: string): { embeddable: boolean; reason: string } {
  if (!finalUrl.startsWith("https:")) return { embeddable: false, reason: "This page is not secure (http), so the browser won't show it inside another page." };
  const xfo = (headers.get("x-frame-options") ?? "").toLowerCase();
  if (/deny|sameorigin/.test(xfo)) return { embeddable: false, reason: "This site does not allow itself to be shown inside other apps." };
  const csp = headers.get("content-security-policy") ?? "";
  const fa = /frame-ancestors\s+([^;]+)/i.exec(csp);
  if (fa) {
    const v = fa[1].trim().toLowerCase();
    if (!/(^|\s)(\*|https:)(\s|$)/.test(v)) return { embeddable: false, reason: "This site limits where it can be shown, and Aurora Browser is not on its list." };
  }
  return { embeddable: true, reason: "" };
}

/** Parses the few RSS fields the start page shows. */
export function parseFeed(xml: string, source: string, max = 8): { title: string; url: string; source: string; time: string }[] {
  const items: { title: string; url: string; source: string; time: string }[] = [];
  const unwrap = (s: string) => squash(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const block = m[0];
    const title = unwrap(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "");
    const url = unwrap(/<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? "");
    const time = unwrap(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? "");
    if (title && /^https?:\/\//.test(url)) items.push({ title: title.slice(0, 160), url, source, time });
    if (items.length >= max) break;
  }
  return items;
}

/** DuckDuckGo's plain results page: pulls out title, address and snippet of each result. */
export function parseSearch(html: string, max = 10): { title: string; url: string; snippet: string; host: string }[] {
  const out: { title: string; url: string; snippet: string; host: string }[] = [];
  const parts = html.split(/class="result__a"/).slice(1);
  for (const part of parts) {
    const href = /href="([^"]+)"/.exec(part)?.[1] ?? "";
    let url = decode(href);
    const wrapped = /[?&]uddg=([^&]+)/.exec(url);
    if (wrapped) { try { url = decodeURIComponent(wrapped[1]); } catch { continue; } }
    if (url.startsWith("//")) url = "https:" + url;
    if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js|ad_provider/.test(url)) continue;
    const title = squash(/>([\s\S]*?)<\/a>/.exec(part)?.[1] ?? "");
    const snippet = squash(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/.exec(part)?.[1] ?? "");
    let host = ""; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { continue; }
    if (title) out.push({ title: title.slice(0, 160), url, snippet: snippet.slice(0, 280), host });
    if (out.length >= max) break;
  }
  return out;
}

export type Hit = { title: string; url: string; snippet: string; host: string };
const hostOf = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** Mojeek's results page. */
export function parseMojeek(html: string, max = 10): Hit[] {
  const out: Hit[] = [];
  for (const part of html.split(/<li\b[^>]*>/i).slice(1)) {
    const h = /<h2\b[^>]*>\s*<a\b[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(part) ?? /<a\b[^>]*class="title"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(part);
    if (!h) continue;
    const url = decode(h[1]);
    if (!/^https?:\/\//.test(url) || /mojeek\.com/.test(hostOf(url))) continue;
    const snippet = squash(/<p\b[^>]*class="s"[^>]*>([\s\S]*?)<\/p>/i.exec(part)?.[1] ?? "");
    const title = squash(h[2]);
    if (title) out.push({ title: title.slice(0, 160), url, snippet: snippet.slice(0, 280), host: hostOf(url) });
    if (out.length >= max) break;
  }
  return out;
}

/** Bing wraps each address in its own redirect; the real one is base64 inside the u= part. */
export function unwrapBing(href: string): string {
  const u = decode(href);
  const m = /[?&]u=a1([A-Za-z0-9_-]+)/.exec(u);
  if (!m) return u;
  try {
    const b = m[1].replace(/-/g, "+").replace(/_/g, "/");
    return atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  } catch { return u; }
}
export function parseBing(html: string, max = 10): Hit[] {
  const out: Hit[] = [];
  for (const part of html.split(/<li\b[^>]*class="b_algo[^"]*"[^>]*>/i).slice(1)) {
    const h = /<h2\b[^>]*>\s*<a\b[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(part);
    if (!h) continue;
    const url = unwrapBing(h[1]);
    if (!/^https?:\/\//.test(url)) continue;
    const snippet = squash(/<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(part)?.[1] ?? "");
    const title = squash(h[2]);
    if (title) out.push({ title: title.slice(0, 160), url, snippet: snippet.slice(0, 280), host: hostOf(url) });
    if (out.length >= max) break;
  }
  return out;
}

/** Bing's RSS results (format=rss): plain XML, no scripts, no bot check. */
export function parseBingRss(xml: string, max = 10): Hit[] {
  const out: Hit[] = [];
  const unwrap = (s: string) => squash(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const block = m[0];
    const title = unwrap(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "");
    const url = unwrap(/<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? "");
    const snippet = unwrap(/<description\b[^>]*>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? "");
    if (title && /^https?:\/\//.test(url)) out.push({ title: title.slice(0, 160), url, snippet: snippet.slice(0, 280), host: hostOf(url) });
    if (out.length >= max) break;
  }
  return out;
}
