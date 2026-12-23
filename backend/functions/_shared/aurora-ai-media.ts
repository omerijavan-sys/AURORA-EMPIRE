/**
 * Helpers for aurora-ai-create (pictures, videos and music). Pure functions, so they can be tested without a network.
 */

export type MediaKind = "image" | "video" | "music";
export interface MediaModel {
  id: string; kind: MediaKind; name: string; maker: string; provider: "openrouter" | "google" | "ideogram";
  provider_model: string; settings: Record<string, unknown>; min_plan: string; credits: number; enabled: boolean; sort: number; tagline: string;
}

export const OPENROUTER = "https://openrouter.ai/api/v1";
export const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
export const IDEOGRAM = "https://api.ideogram.ai";

/** The server secret each provider needs. */
export const KEY_NAME: Record<string, string> = { openrouter: "OPENROUTER_API_KEY", google: "GEMINI_API_KEY", ideogram: "IDEOGRAM_API_KEY" };

export const cleanPrompt = (p: unknown): string => typeof p === "string" ? p.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 2000) : "";

/** OpenRouter's Videos API body for a video model and prompt (settings fixed per model, so the price is known). */
export function videoBody(m: MediaModel, prompt: string): Record<string, unknown> {
  const s = m.settings as { duration?: number; resolution?: string; aspect_ratio?: string; audio?: boolean };
  const body: Record<string, unknown> = { model: m.provider_model, prompt };
  if (typeof s.duration === "number") body.duration = s.duration;
  if (s.resolution) body.resolution = s.resolution;
  if (s.aspect_ratio) body.aspect_ratio = s.aspect_ratio;
  if (typeof s.audio === "boolean") body.generate_audio = s.audio;
  return body;
}

/** OpenRouter chat completions body for a picture model. */
export function imageBody(m: MediaModel, prompt: string, modalities?: string[]): Record<string, unknown> {
  const mods = modalities ?? ((m.settings as { modalities?: string[] }).modalities ?? ["image"]);
  return { model: m.provider_model, messages: [{ role: "user", content: prompt }], modalities: mods, stream: false };
}

/** The other modalities to try once when a provider refuses the first (some picture models also answer in text). */
export const otherModalities = (m: string[]) => (m.includes("text") ? ["image"] : ["image", "text"]);

export interface Found { data?: Uint8Array; url?: string; mime: string }

const b64 = (s: string): Uint8Array => {
  const bin = atob(s.replace(/\s/g, ""));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
};

/** A data: URL to bytes and type, or null. */
export function fromDataUrl(u: string): Found | null {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,(.+)$/is.exec(u);
  if (!m) return null;
  try { return { data: b64(m[2]), mime: m[1].toLowerCase() }; } catch { return null; }
}

/** The first picture in an OpenRouter chat answer: message.images[].image_url.url (a data URL or an https link). */
// deno-lint-ignore no-explicit-any
export function findImage(j: any): Found | null {
  const urls: string[] = [];
  // deno-lint-ignore no-explicit-any
  const walk = (o: any, depth = 0) => {
    if (!o || depth > 8) return;
    if (typeof o === "string") { if (/^data:image\//i.test(o) || /^https:\/\/\S+$/i.test(o)) urls.push(o); return; }
    if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
    if (typeof o === "object") {
      if (typeof o.image_url?.url === "string") urls.unshift(o.image_url.url);
      if (typeof o.b64_json === "string") urls.unshift(`data:image/png;base64,${o.b64_json}`);
      for (const [k, v] of Object.entries(o)) if (k !== "image_url" && k !== "b64_json" && k !== "content") walk(v, depth + 1);
    }
  };
  const msg = j?.choices?.[0]?.message;
  walk(msg?.images ?? []);
  if (!urls.length) walk(msg);
  for (const u of urls) {
    if (u.startsWith("data:")) { const f = fromDataUrl(u); if (f) return f; }
    else if (/^https:\/\//i.test(u) && /\.(png|jpe?g|webp)(\?|$)|image/i.test(u)) return { url: u, mime: "image/png" };
  }
  return null;
}

/** Audio and lyrics in a Gemini Interactions answer (steps[].content[] blocks {type: "audio", data}), or generateContent's inlineData. */
// deno-lint-ignore no-explicit-any
export function findAudio(j: any): (Found & { lyrics: string }) | null {
  let audio: Found | null = null; const text: string[] = [];
  // deno-lint-ignore no-explicit-any
  const walk = (o: any, depth = 0) => {
    if (!o || depth > 10 || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
    const mime = String(o.mime_type ?? o.mimeType ?? "");
    if (!audio && o.type === "audio" && typeof o.data === "string") { try { audio = { data: b64(o.data), mime: mime.startsWith("audio/") ? mime : "audio/mpeg" }; } catch { /* skip */ } }
    const inl = o.inlineData ?? o.inline_data;
    if (!audio && inl && typeof inl.data === "string" && String(inl.mimeType ?? inl.mime_type ?? "").startsWith("audio/")) {
      try { audio = { data: b64(inl.data), mime: String(inl.mimeType ?? inl.mime_type) }; } catch { /* skip */ }
    }
    if (o.type === "text" && typeof o.text === "string") text.push(o.text);
    else if (typeof o.text === "string" && !o.type && depth > 1) text.push(o.text);
    for (const [k, v] of Object.entries(o)) if (k !== "data" && k !== "inlineData" && k !== "inline_data") walk(v, depth + 1);
  };
  walk(j);
  if (!audio) return null;
  return { ...(audio as Found), lyrics: text.join("\n").trim().slice(0, 8000) };
}

/** Still being made at Gemini (an Interactions answer that has no output yet). */
// deno-lint-ignore no-explicit-any
export const geminiPending = (j: any) => typeof j?.status === "string" && /^(in_progress|pending|queued|running|generating)$/i.test(j.status);

export function extFor(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("webm")) return "webm";
  if (mime.startsWith("video/")) return "mp4";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("ogg")) return "ogg";
  if (mime.startsWith("audio/")) return "mp3";
  return "bin";
}

/** Only send the OpenRouter key to OpenRouter's own hosts (their docs ask to check polling and download links). */
export function isOpenRouterUrl(u: string): boolean {
  try { const h = new URL(u); return h.protocol === "https:" && (h.hostname === "openrouter.ai" || h.hostname.endsWith(".openrouter.ai")); } catch { return false; }
}

/** OpenRouter video job states. */
export const videoDone = (s: unknown) => s === "completed";
export const videoFailed = (s: unknown) => s === "failed" || s === "cancelled" || s === "expired";

/** A short, safe reason for the person (never a key or a provider's raw answer). */
export function reasonFor(status: number, what: string): string {
  if (status === 401 || status === 403) return `${what} isn't set up right on the server yet. Your credits were given back.`;
  if (status === 402) return `${what} can't be used right now (the server's AI balance is low). Your credits were given back.`;
  if (status === 429) return `${what} is busy right now. Your credits were given back, please try again in a minute.`;
  if (status === 400 || status === 422) return `${what} couldn't make that. Try describing it another way. Your credits were given back.`;
  return `${what} couldn't make that just now. Your credits were given back.`;
}

/** Keys and tokens never go to the log. */
export const clean = (s: unknown) => String((s as Error)?.message ?? s ?? "").replace(/(sk-or-[A-Za-z0-9_-]+|AIza[0-9A-Za-z_-]{20,}|Bearer\s+\S+)/g, "[hidden]").slice(0, 300);
