// Aurora Chat link previews: title, description, site name and a small image for one public web page.
// Called by signed-in chat users only (deploy with verify_jwt on). Refuses private and local addresses.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "private, max-age=3600" } });

const MAX_HTML = 512 * 1024;
const MAX_IMAGE = 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; AuroraChatLinkPreview/1.0; +https://auroraprime.co.ke/chat/)";

function privateV4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function privateV6(ip: string): boolean {
  const s = ip.toLowerCase();
  if (s === "::" || s === "::1") return true;
  if (s.startsWith("::ffff:")) return privateV4(s.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s);
}

/** Only http(s) on default ports, to hosts that resolve to public addresses. */
async function safeUrl(raw: string): Promise<URL | null> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || (u.port && u.port !== "80" && u.port !== "443")) return null;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host.includes(".") && !host.includes(":")) return null;
  if (/^[\d.]+$/.test(host)) return privateV4(host) ? null : u;
  if (host.includes(":")) return privateV6(host) ? null : u;
  try {
    const [v4, v6] = await Promise.all([
      Deno.resolveDns(host, "A").catch(() => [] as string[]),
      Deno.resolveDns(host, "AAAA").catch(() => [] as string[]),
    ]);
    if (!v4.length && !v6.length) return null;
    if (v4.some(privateV4) || v6.some(privateV6)) return null;
  } catch {
    return null;
  }
  return u;
}

/** Fetches with redirects followed by hand, checking every hop. */
async function get(raw: string, accept: string): Promise<Response | null> {
  let url = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = await safeUrl(url);
    if (!u) return null;
    const res = await fetch(u, { redirect: "manual", headers: { "User-Agent": UA, Accept: accept }, signal: AbortSignal.timeout(5000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, u).toString();
      await res.body?.cancel();
      continue;
    }
    return res.ok ? res : null;
  }
  return null;
}

async function readCapped(res: Response, cap: number): Promise<Uint8Array> {
  const reader = res.body!.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    if (size >= cap) {
      await reader.cancel();
      break;
    }
  }
  const out = new Uint8Array(Math.min(size, cap));
  let at = 0;
  for (const p of parts) {
    const take = Math.min(p.length, out.length - at);
    out.set(p.subarray(0, take), at);
    at += take;
    if (at >= out.length) break;
  }
  return out;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/\s+/g, " ").trim();

function meta(html: string, keys: string[]): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (key && keys.includes(key)) {
      const v = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
      if (v?.trim()) return decode(v);
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { url } = await req.json().catch(() => ({}));
  if (typeof url !== "string" || url.length > 2048) return json({ error: "Bad url" }, 400);
  try {
    const page = await get(url, "text/html,application/xhtml+xml");
    if (!page || !/html/i.test(page.headers.get("content-type") ?? "")) return json({ error: "No preview" }, 404);
    const html = new TextDecoder().decode(await readCapped(page, MAX_HTML));
    const title = meta(html, ["og:title", "twitter:title"]) ?? decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    if (!title) return json({ error: "No preview" }, 404);
    const description = meta(html, ["og:description", "twitter:description", "description"]);
    const site = meta(html, ["og:site_name"]) ?? new URL(page.url || url).hostname.replace(/^www\./, "");
    let image: string | undefined;
    const imageUrl = meta(html, ["og:image", "og:image:url", "twitter:image"]);
    if (imageUrl) {
      try {
        const img = await get(new URL(imageUrl, page.url || url).toString(), "image/*");
        const type = img?.headers.get("content-type")?.split(";")[0] ?? "";
        if (img && /^image\/(jpeg|png|webp|gif)$/.test(type)) {
          const bytes = await readCapped(img, MAX_IMAGE + 1);
          if (bytes.length <= MAX_IMAGE) {
            let bin = "";
            for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            image = `data:${type};base64,${btoa(bin)}`;
          }
        }
      } catch { /* no image */ }
    }
    return json({ title: title.slice(0, 200), description: description?.slice(0, 400), site: site.slice(0, 80), image });
  } catch {
    return json({ error: "No preview" }, 404);
  }
});
