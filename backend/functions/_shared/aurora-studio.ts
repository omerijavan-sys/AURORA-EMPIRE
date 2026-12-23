/**
 * Helpers for aurora-studio (Aurora Video Studio). Pure functions plus the Cloudflare R2 signing, so they can be tested
 * without a network.
 */

// ---------------------------------------------------------------- file types
export type Kind = "video" | "image" | "audio";
/** What the studio takes, by the type the browser reports. MKV is taken when the browser can play it. */
export const TYPES: Record<string, Kind> = {
  "video/mp4": "video", "video/quicktime": "video", "video/webm": "video", "video/x-matroska": "video", "video/matroska": "video",
  "image/jpeg": "image", "image/png": "image", "image/webp": "image", "image/gif": "image",
  "audio/mpeg": "audio", "audio/mp3": "audio", "audio/wav": "audio", "audio/x-wav": "audio", "audio/wave": "audio",
  "audio/mp4": "audio", "audio/x-m4a": "audio", "audio/m4a": "audio", "audio/aac": "audio", "audio/webm": "audio", "audio/ogg": "audio",
};
export const kindOf = (mime: string): Kind | null => TYPES[(mime || "").toLowerCase().split(";")[0].trim()] ?? null;

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
/**
 * What the first bytes of a file say it is (the type the browser reports can be anything). Returns the kind, or null for
 * a file the studio doesn't take. An MP4-family file (ftyp) counts as audio or video by its brand.
 */
export function sniff(b: Uint8Array): Kind | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image";                                     // JPEG
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return "image";                                            // PNG
  if (ascii(b, 0, 4) === "GIF8") return "image";                                                             // GIF
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "image";                               // WEBP
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE") return "audio";                               // WAV
  if (ascii(b, 4, 4) === "ftyp") {                                                                           // MP4, MOV, M4A
    const brand = ascii(b, 8, 4);
    return /^(M4A |M4B |M4P )$/.test(brand) ? "audio" : "video";
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video";                     // WebM, MKV (EBML)
  if (ascii(b, 0, 3) === "ID3") return "audio";                                                              // MP3 with tags
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return "audio";                                               // MP3 / AAC frame
  if (ascii(b, 0, 4) === "OggS") return "audio";                                                             // OGG
  // QuickTime files that start with another atom (wide, mdat, moov) before ftyp
  if (/^(wide|mdat|moov|free|skip)$/.test(ascii(b, 4, 4))) return "video";
  return null;
}
/** A sniffed kind fits the announced one (a WebM or MP4 holding only sound counts for audio too). */
export const kindFits = (announced: Kind, found: Kind | null) =>
  found === announced || (announced === "audio" && found === "video");

// ---------------------------------------------------------------- MP4 size (to check an export's resolution)
/** The largest video track size in an MP4/MOV header (tkhd boxes), from the first bytes of the file; null if not found. */
export function mp4Size(b: Uint8Array): { width: number; height: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let best: { width: number; height: number } | null = null;
  const walk = (start: number, end: number, depth: number) => {
    let p = start;
    while (p + 8 <= end && depth < 8) {
      let size = dv.getUint32(p); const type = ascii(b, p + 4, 4); let head = 8;
      if (size === 1) { if (p + 16 > end) return; size = Number(dv.getBigUint64(p + 8)); head = 16; }
      else if (size === 0) size = end - p;
      if (size < head) return;
      const boxEnd = Math.min(end, p + size);
      if (type === "moov" || type === "trak") walk(p + head, boxEnd, depth + 1);
      else if (type === "tkhd" && boxEnd - p >= head + 84) {
        const v = b[p + head];
        const off = p + head + (v === 1 ? 88 : 76);
        if (off + 8 <= boxEnd) {
          const width = dv.getUint32(off) / 65536, height = dv.getUint32(off + 4) / 65536;
          if (width > 0 && height > 0 && (!best || width * height > best.width * best.height)) best = { width: Math.round(width), height: Math.round(height) };
        }
      }
      if (p + size > end && type !== "moov") return;
      p += size;
    }
  };
  walk(0, b.length, 0);
  return best;
}
/** An MP4's length in seconds from its mvhd box (first bytes of the file); null if not found. */
export function mp4Duration(b: Uint8Array): number | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 0;
  while (p + 8 <= b.length) {
    let size = dv.getUint32(p); const type = ascii(b, p + 4, 4); let head = 8;
    if (size === 1 && p + 16 <= b.length) { size = Number(dv.getBigUint64(p + 8)); head = 16; } else if (size === 0) size = b.length - p;
    if (size < head) return null;
    if (type === "moov") {
      let q = p + head; const end = Math.min(b.length, p + size);
      while (q + 8 <= end) {
        const s2 = dv.getUint32(q); const t2 = ascii(b, q + 4, 4);
        if (t2 === "mvhd" && q + 32 <= end) {
          const v = b[q + 8];
          if (v === 1 && q + 44 <= end) { const ts = dv.getUint32(q + 28); const d = Number(dv.getBigUint64(q + 32)); return ts ? d / ts : null; }
          const ts = dv.getUint32(q + 20); const d = dv.getUint32(q + 24); return ts ? d / ts : null;
        }
        if (s2 < 8) return null;
        q += s2;
      }
      return null;
    }
    p += size;
  }
  return null;
}
/** The plan's export height allows this frame: the short side of the frame is what 720p, 1080p and 4K mean. */
export const withinHeight = (s: { width: number; height: number }, maxHeight: number) => Math.min(s.width, s.height) <= maxHeight + 8;

// ---------------------------------------------------------------- storage
export const SUPABASE_PART = 45 * 1024 * 1024;     // under Supabase's 50 MB a file on the Free plan
export const R2_PART = 50 * 1024 * 1024;
export const partsFor = (bytes: number, store: "supabase" | "r2") => Math.max(1, Math.ceil(bytes / (store === "r2" ? R2_PART : SUPABASE_PART)));
export const partPath = (path: string, n: number, parts: number) => parts > 1 ? `${path}.p${n}` : path;

// ---------------------------------------------------------------- Cloudflare R2 (S3 signature V4)
export interface R2 { account: string; key: string; secret: string; bucket: string }
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}
const sha = async (s: string | Uint8Array) => hex(await crypto.subtle.digest("SHA-256", typeof s === "string" ? enc.encode(s) : s));
/** RFC 3986 encoding, as S3 wants it (slashes kept in paths). */
export const uri = (s: string, slash = false) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(slash ? /%2F/g : /$^/, "/");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

async function signingKey(secret: string, day: string, region = "auto") {
  const k1 = await hmac(enc.encode(`AWS4${secret}`), day);
  const k2 = await hmac(k1, region);
  const k3 = await hmac(k2, "s3");
  return hmac(k3, "aws4_request");
}

/** A presigned S3 (signature V4) URL: any S3-style host, path and region. */
export async function presignV4(o: { host: string; path: string; region: string; key: string; secret: string; method: string; query?: Record<string, string>; seconds: number; now: Date }): Promise<string> {
  const amz = stamp(o.now), day = amz.slice(0, 8), scope = `${day}/${o.region}/s3/aws4_request`;
  const q: Record<string, string> = { ...(o.query ?? {}), "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${o.key}/${scope}`,
    "X-Amz-Date": amz, "X-Amz-Expires": String(Math.min(o.seconds, 604800)), "X-Amz-SignedHeaders": "host" };
  const qs = Object.keys(q).sort().map((k) => `${uri(k)}=${uri(q[k])}`).join("&");
  const canonical = [o.method, o.path, qs, `host:${o.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amz, scope, await sha(canonical)].join("\n");
  const sig = hex(await hmac(await signingKey(o.secret, day, o.region), toSign));
  return `https://${o.host}${o.path}?${qs}&X-Amz-Signature=${sig}`;
}
/** A presigned URL for one R2 request (PUT a part, GET a file), good for `seconds`. */
export const r2Presign = (r2: R2, method: string, key: string, query: Record<string, string> = {}, seconds = 3600, now = new Date()) =>
  presignV4({ host: `${r2.account}.r2.cloudflarestorage.com`, path: `/${uri(r2.bucket)}/${uri(key, true)}`, region: "auto", key: r2.key, secret: r2.secret, method, query, seconds, now });

/** A signed request to R2 from the server (multipart start and finish, HEAD, DELETE, CORS). */
export async function r2Fetch(r2: R2, method: string, key: string, query: Record<string, string> = {}, body = "", headers: Record<string, string> = {}, now = new Date()): Promise<Response> {
  const host = `${r2.account}.r2.cloudflarestorage.com`;
  const amz = stamp(now), day = amz.slice(0, 8), scope = `${day}/auto/s3/aws4_request`;
  const payload = await sha(body);
  const h: Record<string, string> = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), host, "x-amz-date": amz, "x-amz-content-sha256": payload };
  const names = Object.keys(h).sort();
  const qs = Object.keys(query).sort().map((k) => `${uri(k)}=${uri(query[k])}`).join("&");
  const path = key ? `/${uri(r2.bucket)}/${uri(key, true)}` : `/${uri(r2.bucket)}`;
  const canonical = [method, path, qs, names.map((n) => `${n}:${h[n].trim()}\n`).join(""), names.join(";"), payload].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amz, scope, await sha(canonical)].join("\n");
  const sig = hex(await hmac(await signingKey(r2.secret, day), toSign));
  h.authorization = `AWS4-HMAC-SHA256 Credential=${r2.key}/${scope}, SignedHeaders=${names.join(";")}, Signature=${sig}`;
  delete h.host;
  return fetch(`https://${host}${path}${qs ? `?${qs}` : ""}`, { method, headers: h, body: body || undefined, signal: AbortSignal.timeout(60000) });
}

export const xmlTag = (xml: string, tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1] ?? null;
const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const completeXml = (parts: { n: number; etag: string }[]) =>
  `<CompleteMultipartUpload>${parts.sort((a, b) => a.n - b.n).map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${xmlEsc(p.etag)}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
export const corsXml = (origins: string[]) =>
  `<CORSConfiguration><CORSRule>${origins.map((o) => `<AllowedOrigin>${xmlEsc(o)}</AllowedOrigin>`).join("")}<AllowedMethod>GET</AllowedMethod><AllowedMethod>PUT</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><ExposeHeader>Content-Length</ExposeHeader><ExposeHeader>Content-Range</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>`;

// ---------------------------------------------------------------- AI video settings
/** The aspect ratio each OpenRouter video model takes, nearest to the project's. */
export function aspectFor(project: string, supported: string[] | null): string {
  const order: Record<string, string[]> = {
    "9:16": ["9:16", "3:4", "2:3", "1:1"], "16:9": ["16:9", "21:9", "4:3", "3:2"], "1:1": ["1:1", "4:3", "3:4", "16:9"],
    "4:5": ["4:5", "3:4", "2:3", "9:16", "1:1"],
  };
  const want = order[project] ?? ["16:9"];
  if (!supported?.length) return want[0] === "4:5" ? "9:16" : want[0];
  return want.find((a) => supported.includes(a)) ?? supported[0];
}
/** What OpenRouter's list says each model in Aurora AI's video list takes (Dec 2026). */
export const VIDEO_CAPS: Record<string, { aspects: string[]; first: boolean; last: boolean }> = {
  "x-ai/grok-imagine-video-1.5-lite": { aspects: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"], first: true, last: false },
  "x-ai/grok-imagine-video-1.5": { aspects: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"], first: true, last: true },
  "google/veo-3.1-lite": { aspects: ["16:9", "9:16"], first: true, last: true },
  "google/veo-3.1-fast": { aspects: ["16:9", "9:16"], first: true, last: true },
  "google/veo-3.1": { aspects: ["16:9", "9:16"], first: true, last: true },
  "google/gemini-omni-1.2-flash": { aspects: ["16:9", "9:16"], first: true, last: true },
  "bytedance/seedance-2.0-mini": { aspects: ["1:1", "3:4", "9:16", "4:3", "16:9", "21:9"], first: true, last: true },
  "bytedance/seedance-2.0": { aspects: ["1:1", "3:4", "9:16", "4:3", "16:9", "21:9"], first: true, last: true },
  "bytedance/seedance-2.5": { aspects: ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"], first: true, last: true },
  "alibaba/wan-3.0": { aspects: ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"], first: true, last: true },
  "minimax/hailuo-3-max": { aspects: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"], first: true, last: true },
  "minimax/hailuo-3": { aspects: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"], first: true, last: true },
  "meta/muse-video-2": { aspects: ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], first: false, last: false },
  "runway/gen-4.5": { aspects: ["16:9", "9:16"], first: true, last: false },
  "black-forest-labs/flux-3-1-video": { aspects: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"], first: true, last: false },
};
/** Tools that start from a picture need a model that takes a first frame. */
export const takesFrame = (providerModel: string) => VIDEO_CAPS[providerModel]?.first ?? false;

/** The words the edit model is given for each background or quality tool (the person's words are added for Replace). */
export function editPrompt(tool: string, words: string): string {
  if (tool === "green_screen") return "Replace the entire background with a flat, evenly lit pure chroma-key green (#00FF00) backdrop. Keep every person and foreground object exactly as they are, with clean edges, the same motion, framing and timing. Do not add anything.";
  if (tool === "replace_bg") return `Replace the background with: ${words}. Keep every person and foreground object exactly as they are, with the same motion, framing, lighting on them and timing.`;
  return "Enhance this video: sharpen faces and fine detail, reduce noise and compression artifacts, improve lighting and color naturally. Keep the content, motion, framing and timing exactly the same.";
}

// ---------------------------------------------------------------- captions and voice
export interface Word { w: string; s: number; e: number }
/** Groq Whisper's verbose_json (word timestamps) to the studio's words, moved by `offset` seconds. */
// deno-lint-ignore no-explicit-any
export function whisperWords(j: any, offset = 0): Word[] {
  const out: Word[] = [];
  const words = Array.isArray(j?.words) ? j.words : [];
  for (const w of words) {
    const t = String(w?.word ?? "").trim();
    if (!t || !Number.isFinite(w?.start) || !Number.isFinite(w?.end)) continue;
    out.push({ w: t, s: round(w.start + offset), e: round(Math.max(w.end, w.start + 0.05) + offset) });
  }
  if (out.length) return out;
  // no word times: spread each segment's words over its time
  for (const g of Array.isArray(j?.segments) ? j.segments : []) out.push(...spread(String(g?.text ?? ""), Number(g?.start), Number(g?.end), offset));
  return out;
}
/** A segment's words spread over its time by length (when a model gives only segment times). */
export function spread(text: string, start: number, end: number, offset = 0): Word[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  const total = words.reduce((n, w) => n + w.length + 1, 0);
  let t = start; const out: Word[] = [];
  for (const w of words) { const d = (end - start) * (w.length + 1) / total; out.push({ w, s: round(t + offset), e: round(t + d + offset) }); t += d; }
  return out;
}
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Gemini's answer for captions: {"segments":[{"start":1.2,"end":3.4,"text":"…"}]}, to words. */
// deno-lint-ignore no-explicit-any
export function geminiWords(text: string, offset = 0): Word[] {
  const m = /\{[\s\S]*\}/.exec(text || "");
  if (!m) return [];
  // deno-lint-ignore no-explicit-any
  let j: any; try { j = JSON.parse(m[0]); } catch { return []; }
  const out: Word[] = [];
  for (const g of Array.isArray(j?.segments) ? j.segments : []) {
    if (Array.isArray(g?.words) && g.words.length) {
      for (const w of g.words) if (w?.w && Number.isFinite(w.s) && Number.isFinite(w.e)) out.push({ w: String(w.w), s: round(w.s + offset), e: round(w.e + offset) });
    } else out.push(...spread(String(g?.text ?? ""), Number(g?.start), Number(g?.end), offset));
  }
  return out;
}

/** 16-bit PCM (what Gemini's voices send, 24 kHz mono) as a WAV file. */
export function pcmToWav(pcm: Uint8Array, rate = 24000, channels = 1): Uint8Array {
  const out = new Uint8Array(44 + pcm.length); const dv = new DataView(out.buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  w(0, "RIFF"); dv.setUint32(4, 36 + pcm.length, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, channels, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * channels * 2, true);
  dv.setUint16(32, channels * 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}
/** Gemini's prebuilt voices offered in the studio. */
export const VOICES = ["Kore", "Puck", "Charon", "Zephyr", "Fenrir", "Leda", "Aoede", "Orus", "Callirrhoe", "Enceladus"];

/** Units a tool is charged in: minutes of audio, seconds of video, or 500 characters of text. */
export function unitsFor(unit: string, o: { seconds?: number; chars?: number }): number {
  if (unit === "minute") return Math.max(1, Math.ceil((o.seconds ?? 0) / 60));
  if (unit === "second") return Math.max(1, Math.ceil(o.seconds ?? 0));
  if (unit === "chars500") return Math.max(1, Math.ceil((o.chars ?? 0) / 500));
  return 1;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
