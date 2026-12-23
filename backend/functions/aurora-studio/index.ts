/**
 * Aurora Video Studio's server. Deploy with verify_jwt = false: the person's Supabase session is checked here with
 * Supabase Auth, as aurora-ai-create does. Every action needs a signed-in, unbanned person, and works only on their own
 * projects and files.
 *
 *   limits                                 the person's plan limits, the AI tools with their credits, the video models
 *                                          (ready, with whether they start from a picture), where files are stored.
 *   upload_start {project,name,mime,bytes,source}
 *                                          checks type, file size, the project's total and the hourly limit for the plan
 *                                          (_vstudio_upload_start), then returns one signed upload link per part.
 *   upload_urls {media, parts}             fresh links for parts not sent yet (to carry on an upload).
 *   upload_extra {media, what, bytes}      a link for the small editing copy (proxy) or the thumbnail.
 *   upload_done {media, etags, meta}       finishes the upload, checks the stored size is the announced size and the first
 *                                          bytes are really that kind of file (an export's resolution must fit the plan),
 *                                          else deletes it.
 *   urls {project}                         signed links (6 hours) to the project's files.
 *   media_delete {media}, project_delete {project}
 *   ai_start {project, tool, model?, prompt?, frame?, source?}
 *                                          charges the tool's credits (_vstudio_charge) and starts it at OpenRouter.
 *   ai_status {id}                         asks OpenRouter; a finished clip is copied into the project's media. A failed
 *                                          run's credits are given back once (ai_credit_refund).
 *   captions {project, audio, seconds, lang, offset}
 *                                          transcribes with Groq Whisper (word times), else Gemini; credits a minute.
 *   tts {project, text, voice}             Gemini's voices; saved as audio in the project.
 *   cleanup                                admins: deletes expired projects' files now (also runs by itself once an hour).
 *   r2_cors                                admins: lets the website upload to and read from the R2 bucket.
 *
 * Secrets (never logged or sent to the app): OPENROUTER_API_KEY, GROQ_API_KEY, GEMINI_API_KEY, and for Cloudflare R2
 * R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET. Without the R2 ones, files go to Supabase Storage.
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clean, isOpenRouterUrl, OPENROUTER, GEMINI, reasonFor, videoDone, videoFailed } from "../_shared/aurora-ai-media.ts";
import {
  aspectFor, completeXml, corsXml, editPrompt, geminiWords, kindFits, kindOf, mp4Duration, mp4Size, partPath, partsFor, pcmToWav,
  type R2, r2Fetch, r2Presign, R2_PART, sniff, SUPABASE_PART, takesFrame, unitsFor, UUID, VIDEO_CAPS, VOICES, whisperWords, withinHeight, xmlTag,
} from "../_shared/aurora-studio.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const BUCKET = "aurora-studio";
const LINK_SECONDS = 6 * 3600;
const env = (k: string) => Deno.env.get(k) ?? "";
const r2 = (): R2 | null => env("R2_ACCOUNT_ID") && env("R2_ACCESS_KEY_ID") && env("R2_SECRET_ACCESS_KEY")
  ? { account: env("R2_ACCOUNT_ID"), key: env("R2_ACCESS_KEY_ID"), secret: env("R2_SECRET_ACCESS_KEY"), bucket: env("R2_BUCKET") || "aurora-studio" } : null;
const orHeaders = () => ({ Authorization: `Bearer ${env("OPENROUTER_API_KEY")}`, "Content-Type": "application/json",
  "HTTP-Referer": "https://auroraprime.co.ke/ai/", "X-Title": "Aurora Video Studio" });

class Fail extends Error { constructor(public status: number, msg: string, public body: Record<string, unknown> = {}) { super(msg); } }
type Media = { id: string; project_id: string; user_id: string; kind: string; source: string; name: string; mime: string; bytes: number;
  store: "supabase" | "r2"; path: string; parts: number; upload_id: string | null; proxy_path: string | null; proxy_bytes: number | null;
  thumb_path: string | null; duration: number | null; width: number | null; height: number | null; status: string };
type Job = { id: string; user_id: string; project_id: string; tool: string; model: string | null; prompt: string; units: number; credits: number;
  tx: number | null; status: string; provider_job: string | null; result_media: string | null; error: string | null; created_at: string; updated_at: string };
type Limits = { plan: string; rank: number; admin: boolean; project_bytes: number; file_bytes: number; max_height: number; watermark: boolean;
  keep_days: number | null; ai_level: number; versions: boolean; blocked: boolean };

// ---------------------------------------------------------------- storage
async function uploadLinks(admin: SupabaseClient, m: Media, parts: number[]): Promise<{ n: number; url: string }[]> {
  const out: { n: number; url: string }[] = [];
  const R = r2();
  for (const n of parts) {
    if (n < 0 || n >= m.parts) continue;
    if (m.store === "r2") {
      if (!R) throw new Fail(503, "R2 isn't set up");
      out.push({ n, url: m.upload_id
        ? await r2Presign(R, "PUT", m.path, { partNumber: String(n + 1), uploadId: m.upload_id }, LINK_SECONDS)
        : await r2Presign(R, "PUT", m.path, {}, LINK_SECONDS) });
    } else {
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(partPath(m.path, n, m.parts), { upsert: true });
      if (error || !data) throw new Fail(500, `upload link: ${error?.message}`);
      out.push({ n, url: data.signedUrl });
    }
  }
  return out;
}
async function singleLink(admin: SupabaseClient, store: string, path: string): Promise<string> {
  if (store === "r2") { const R = r2(); if (!R) throw new Fail(503, "R2 isn't set up"); return r2Presign(R, "PUT", path, {}, LINK_SECONDS); }
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
  if (error || !data) throw new Fail(500, `upload link: ${error?.message}`);
  return data.signedUrl;
}
async function readLinks(admin: SupabaseClient, store: string, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  if (store === "r2") { const R = r2(); if (!R) return paths.map(() => ""); return Promise.all(paths.map((p) => r2Presign(R, "GET", p, {}, LINK_SECONDS))); }
  const { data } = await admin.storage.from(BUCKET).createSignedUrls(paths, LINK_SECONDS);
  return paths.map((p) => data?.find((d) => d.path === p)?.signedUrl ?? "");
}
/** The sizes of what was stored for a file (all parts together), or null when something is missing. */
async function storedBytes(admin: SupabaseClient, m: Media): Promise<number | null> {
  if (m.store === "r2") {
    const R = r2(); if (!R) return null;
    const r = await r2Fetch(R, "HEAD", m.path);
    return r.ok ? Number(r.headers.get("content-length") ?? -1) : null;
  }
  const { data } = await admin.rpc("_vstudio_object_sizes", { p_prefix: m.path });
  const sizes = (data ?? {}) as Record<string, number>;
  let total = 0;
  for (let n = 0; n < m.parts; n++) { const s = sizes[partPath(m.path, n, m.parts)]; if (!s) return null; total += s; }
  return total;
}
async function firstBytes(admin: SupabaseClient, store: string, path: string, n: number): Promise<Uint8Array> {
  const [u] = await readLinks(admin, store, [path]);
  if (!u) return new Uint8Array();
  const r = await fetch(u, { headers: { Range: `bytes=0-${n - 1}` }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) return new Uint8Array();
  return new Uint8Array(await r.arrayBuffer()).subarray(0, n);
}
async function removeFiles(admin: SupabaseClient, f: { store: string; path: string; parts: number; upload_id?: string | null; proxy_path?: string | null; thumb_path?: string | null }) {
  const paths = [...Array.from({ length: f.parts }, (_, n) => partPath(f.path, n, f.parts)), f.proxy_path, f.thumb_path].filter(Boolean) as string[];
  try {
    if (f.store === "r2") {
      const R = r2(); if (!R) return;
      if (f.upload_id) await r2Fetch(R, "DELETE", f.path, { uploadId: f.upload_id }).catch(() => {});
      for (const p of paths) await r2Fetch(R, "DELETE", p).catch(() => {});
    } else await admin.storage.from(BUCKET).remove(paths);
  } catch (e) { console.error("remove files:", clean(e)); }
}
/** Deletes a media row, and its files when no other row (a duplicated project) still uses them. */
async function deleteMedia(admin: SupabaseClient, m: Media) {
  await admin.from("vstudio_media").delete().eq("id", m.id);
  const { count } = await admin.from("vstudio_media").select("id", { count: "exact", head: true }).eq("path", m.path);
  if (!count) await removeFiles(admin, m);
}
/** Saves bytes the server made (an AI clip, a voice) as a ready file of the project. */
async function saveMade(admin: SupabaseClient, user: string, project: string, kind: string, source: string, name: string, mime: string, bytes: Uint8Array,
  meta: { duration?: number | null; width?: number | null; height?: number | null; has_audio?: boolean | null } = {}): Promise<Media> {
  const store = r2() ? "r2" : "supabase";
  if (store === "supabase" && bytes.length > SUPABASE_PART) throw new Fail(413, "file too big for storage");
  const id = crypto.randomUUID();
  const path = `${user}/${project}/${id}`;
  if (store === "r2") {
    const u = await r2Presign(r2()!, "PUT", path, {}, 600);
    const r = await fetch(u, { method: "PUT", body: bytes, headers: { "Content-Type": mime }, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Fail(500, `r2 put ${r.status}`);
  } else {
    const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
    if (up.error) throw new Fail(500, `storage: ${up.error.message}`);
  }
  const { data, error } = await admin.from("vstudio_media").insert({ id, project_id: project, user_id: user, kind, source, name: name.slice(0, 120), mime,
    bytes: bytes.length, store, path, parts: 1, status: "ready", duration: meta.duration ?? null, width: meta.width ?? null, height: meta.height ?? null,
    has_audio: meta.has_audio ?? null }).select("*").single();
  if (error || !data) { await removeFiles(admin, { store, path, parts: 1 }); throw new Fail(500, `media row: ${error?.message}`); }
  return data as Media;
}
/** What the app gets for a media row (no storage paths). */
const mediaView = (m: Media) => ({ id: m.id, project_id: m.project_id, kind: m.kind, source: m.source, name: m.name, mime: m.mime, bytes: m.bytes,
  parts: m.parts, duration: m.duration, width: m.width, height: m.height, status: m.status, proxy: !!m.proxy_path, thumb: !!m.thumb_path });

// ---------------------------------------------------------------- cleanup of expired projects
let lastCleanup = 0;
async function cleanup(admin: SupabaseClient): Promise<number> {
  lastCleanup = Date.now();
  const { data, error } = await admin.rpc("_vstudio_cleanup", { p_limit: 200 });
  if (error) { console.error("cleanup:", clean(error.message)); return 0; }
  const gone = (data ?? []) as { store: string; path: string; parts: number; upload_id: string | null; proxy_path: string | null; thumb_path: string | null }[];
  for (const f of gone) await removeFiles(admin, f);
  return gone.length;
}

// ---------------------------------------------------------------- AI runs
async function refund(admin: SupabaseClient, tx: number | null, why: string) {
  if (tx === null) return;
  try { await admin.rpc("ai_credit_refund", { p_tx: tx, p_note: why.slice(0, 200) }); } catch (e) { console.error("refund failed:", clean(e)); }
}
async function failJob(admin: SupabaseClient, j: Job, reason: string, log: string) {
  console.error(`studio ${j.tool} failed:`, log);
  const { data } = await admin.from("vstudio_jobs").update({ status: "failed", error: reason, updated_at: new Date().toISOString() })
    .eq("id", j.id).in("status", ["running", "saving"]).select("id");
  if (data?.length) await refund(admin, j.tx, `studio ${j.tool} failed`);   // once
}
function chargeError(ch: Record<string, unknown>): Response {
  switch (ch.reason) {
    case "model": return json({ error: `${ch.tool_name} comes with Aurora AI ${ch.needs_name}. Upgrade to use it.`, upgrade: true, plan: ch.plan, needs: ch.needs }, 403);
    case "credits": return json({ error: "Out of credits, upgrade or top up", credits: true, cost: ch.cost, plan: ch.plan, available: ch.available }, 402);
    case "fast": return json({ error: "You are going a bit fast. Give Aurora a few seconds." }, 429);
    case "busy": return json({ error: "You already have 3 AI tools running. Wait for one to finish." }, 429);
    case "too_long": return json({ error: `That's too long for this tool (up to ${ch.max} ${ch.unit === "minute" ? "minutes" : ch.unit === "second" ? "seconds" : "× 500 characters"}).` }, 400);
    case "blocked": return json({ error: "Your Aurora AI account is paused.", blocked: true }, 403);
    case "signin": return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
    default: return json({ error: "That tool isn't available." }, 400);
  }
}
async function mediaOf(admin: SupabaseClient, user: string, id: unknown): Promise<Media | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const { data } = await admin.from("vstudio_media").select("*").eq("id", id).eq("user_id", user).eq("status", "ready").maybeSingle();
  return (data as Media | null) ?? null;
}
async function pollJob(admin: SupabaseClient, j: Job): Promise<void> {
  const name = "That AI tool";
  if (!j.provider_job) { await failJob(admin, j, reasonFor(500, name), "no provider job"); return; }
  const r = await fetch(`${OPENROUTER}/videos/${encodeURIComponent(j.provider_job)}`, { headers: orHeaders(), signal: AbortSignal.timeout(30000) });
  if (r.status === 429) return;
  if (!r.ok) { if (r.status === 404 || r.status === 400) await failJob(admin, j, reasonFor(r.status, name), `poll ${r.status}`); return; }
  const s = await r.json();
  if (videoFailed(s?.status)) { await failJob(admin, j, reasonFor(400, name), `video ${s.status}: ${clean(s?.error?.message ?? s?.error ?? "")}`); return; }
  if (!videoDone(s?.status)) {
    if (Date.parse(j.created_at) < Date.now() - 45 * 60000) await failJob(admin, j, reasonFor(500, name), "took over 45 minutes");
    return;
  }
  const { data: claimed } = await admin.from("vstudio_jobs").update({ status: "saving", updated_at: new Date().toISOString() })
    .eq("id", j.id).or(`status.eq.running,and(status.eq.saving,updated_at.lt.${new Date(Date.now() - 5 * 60000).toISOString()})`).select("id");
  if (!claimed?.length) return;
  try {
    const links: string[] = [...(Array.isArray(s?.unsigned_urls) ? s.unsigned_urls : []), `${OPENROUTER}/videos/${encodeURIComponent(j.provider_job)}/content`];
    let got: Uint8Array | null = null; let mime = "video/mp4";
    for (const u of links) {
      if (typeof u !== "string" || !isOpenRouterUrl(u)) continue;
      try {
        const d = await fetch(u, { headers: { Authorization: `Bearer ${env("OPENROUTER_API_KEY")}` }, signal: AbortSignal.timeout(120000) });
        if (!d.ok) continue;
        got = new Uint8Array(await d.arrayBuffer()); mime = (d.headers.get("content-type") ?? "video/mp4").split(";")[0];
        break;
      } catch (e) { console.error("video download:", clean(e)); }
    }
    if (!got?.length) throw new Fail(502, "video download failed");
    const size = mp4Size(got.subarray(0, Math.min(got.length, 4 << 20))) ?? mp4Size(got);
    const label = { generate: "AI clip", broll: "AI B-roll", image_video: "AI clip from picture", extend: "Extended clip", green_screen: "Green screen",
      replace_bg: "New background", enhance: "Enhanced", upscale_1080: "Upscaled 1080p", upscale_4k: "Upscaled 4K" }[j.tool] ?? "AI clip";
    const m = await saveMade(admin, j.user_id, j.project_id, "video", "ai", `${label}: ${j.prompt || "clip"}`.slice(0, 120), mime.startsWith("video/") ? mime : "video/mp4", got,
      { duration: mp4Duration(got), width: size?.width ?? null, height: size?.height ?? null, has_audio: true });
    await admin.from("vstudio_jobs").update({ status: "done", result_media: m.id, error: null, updated_at: new Date().toISOString() }).eq("id", j.id);
  } catch (e) {
    await failJob(admin, j, reasonFor(e instanceof Fail ? e.status : 500, name), clean(e));
  }
}
const jobView = (j: Job) => ({ id: j.id, tool: j.tool, model: j.model, prompt: j.prompt, status: j.status === "saving" ? "running" : j.status,
  credits: j.credits, error: j.error, result_media: j.result_media, created_at: j.created_at });

// ---------------------------------------------------------------- captions and voices
function b64(s: string): Uint8Array { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
function toB64(u: Uint8Array): string { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
async function transcribe(wav: Uint8Array, lang: string, offset: number): Promise<{ words: { w: string; s: number; e: number }[]; by: string }> {
  const groq = env("GROQ_API_KEY");
  if (groq) {
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "speech.wav");
    form.append("model", "whisper-large-v3-turbo");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("timestamp_granularities[]", "segment");
    form.append("temperature", "0");
    if (lang === "en" || lang === "sw") form.append("language", lang);
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${groq}` }, body: form, signal: AbortSignal.timeout(120000) });
    if (r.ok) return { words: whisperWords(await r.json(), offset), by: "whisper" };
    console.error("groq captions", r.status, clean(await r.text()));
  }
  const g = env("GEMINI_API_KEY");
  if (!g) throw new Fail(503, "no transcription key");
  const language = lang === "sw" ? "Swahili" : lang === "en" ? "English" : "the language spoken";
  const prompt = `Transcribe the speech in this audio exactly, in ${language}. Reply with only JSON: {"segments":[{"start":seconds,"end":seconds,"text":"...","words":[{"w":"word","s":seconds,"e":seconds}]}]}. Times are seconds from the start of the audio. Leave out music and silence.`;
  const r = await fetch(`${GEMINI}/models/gemini-2.5-flash:generateContent`, { method: "POST", headers: { "x-goog-api-key": g, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "audio/wav", data: toB64(wav) } }, { text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0 } }),
    signal: AbortSignal.timeout(150000) });
  if (!r.ok) throw new Fail(r.status, `gemini captions ${r.status} ${clean(await r.text())}`);
  const j = await r.json();
  const text = (j?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  return { words: geminiWords(text, offset), by: "gemini" };
}
async function speak(text: string, voice: string): Promise<Uint8Array> {
  const g = env("GEMINI_API_KEY");
  if (!g) throw new Fail(503, "no voice key");
  const r = await fetch(`${GEMINI}/models/gemini-2.5-flash-preview-tts:generateContent`, { method: "POST", headers: { "x-goog-api-key": g, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }),
    signal: AbortSignal.timeout(150000) });
  if (!r.ok) throw new Fail(r.status, `gemini tts ${r.status} ${clean(await r.text())}`);
  const j = await r.json();
  const data = j?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: { data?: string } }) => p?.inlineData?.data)?.inlineData?.data;
  if (!data) throw new Fail(502, "gemini tts: no audio");
  return pcmToWav(b64(data), 24000, 1);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
    // deno-lint-ignore no-explicit-any
    let body: any = {};
    try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
    const action = String(body?.action ?? "");

    const session = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!session) return json({ error: "Sign in with your Primegram X account to use Video Studio.", signin: true }, 401);
    const { data: who, error: whoErr } = await admin.auth.getUser(session);
    const user = who?.user as { id: string; is_anonymous?: boolean } | undefined;
    if (whoErr || !user || user.is_anonymous) return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
    const { data: lim } = await admin.rpc("_vstudio_limits", { p_user: user.id });
    const limits = lim as Limits | null;
    if (!limits) return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
    if (Date.now() - lastCleanup > 3600000) { const c = cleanup(admin); try { // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(c); } catch { /* runs anyway */ } }
    const ownProject = async (id: unknown) => {
      if (typeof id !== "string" || !UUID.test(id)) return null;
      const { data } = await admin.from("vstudio_projects").select("id,aspect,expires_at").eq("id", id).eq("user_id", user.id).maybeSingle();
      if (!data || (data.expires_at && Date.parse(data.expires_at) <= Date.now())) return null;
      return data as { id: string; aspect: string };
    };

    if (action === "limits") {
      const [{ data: tools }, { data: models }] = await Promise.all([
        admin.from("vstudio_tools").select("id,name,min_plan,credits,unit,max_units").eq("enabled", true).order("sort"),
        admin.from("ai_media_models").select("id,name,maker,provider,provider_model,min_plan,credits,sort,tagline,settings").eq("kind", "video").eq("enabled", true).order("credits"),
      ]);
      const orReady = !!env("OPENROUTER_API_KEY");
      return json({
        limits, store: r2() ? "r2" : "supabase", part_bytes: r2() ? R2_PART : SUPABASE_PART,
        keys: { video: orReady, captions: !!(env("GROQ_API_KEY") || env("GEMINI_API_KEY")), voice: !!env("GEMINI_API_KEY") },
        tools: tools ?? [], voices: VOICES,
        // lowest to highest by credits; only models OpenRouter lists today (Kling isn't, so it never shows)
        models: (models ?? []).filter((m) => m.provider === "openrouter" && orReady && VIDEO_CAPS[m.provider_model]).map((m) => ({
          id: m.id, name: m.name, maker: m.maker, min_plan: m.min_plan, credits: m.credits, tagline: m.tagline,
          seconds: (m.settings as { duration?: number })?.duration ?? null, frame: takesFrame(m.provider_model),
        })),
      });
    }

    if (action === "upload_start") {
      const project = await ownProject(body?.project);
      if (!project) return json({ error: "Project not found" }, 404);
      const mime = String(body?.mime ?? "").toLowerCase().split(";")[0].trim();
      const bytes = Number(body?.bytes);
      const source = ["upload", "voice", "export", "frame"].includes(body?.source) ? body.source : "upload";
      const kind = kindOf(mime);
      if (!kind) return json({ error: "Video Studio takes MP4, MOV, WEBM, MKV, JPG, PNG, WEBP, GIF, MP3, WAV and M4A files." }, 415);
      if (!Number.isSafeInteger(bytes) || bytes <= 0) return json({ error: "That file is empty." }, 400);
      const store = r2() ? "r2" : "supabase";
      const parts = partsFor(bytes, store);
      const { data: st, error } = await admin.rpc("_vstudio_upload_start", { p_user: user.id, p_project: project.id, p_kind: kind, p_source: source,
        p_mime: mime, p_bytes: bytes, p_name: String(body?.name ?? "").slice(0, 120), p_store: store, p_parts: parts });
      if (error || !st) { console.error("upload start:", clean(error?.message)); return json({ error: "Couldn't start the upload. Please try again." }, 500); }
      if (!st.ok) {
        const mb = (n: number) => n >= 1073741824 ? `${Math.round(n / 1073741824)} GB` : `${Math.round(n / 1048576)} MB`;
        switch (st.reason) {
          case "file": return json({ error: `Your plan takes files up to ${mb(st.limit)}.`, upgrade: st.plan !== "max", plan: st.plan }, 413);
          case "project_full": return json({ error: `This project is full: your plan takes ${mb(st.limit)} of uploads a project.`, upgrade: true, plan: st.plan }, 413);
          case "fast": return json({ error: "That's a lot of uploads this hour. Try again a little later." }, 429);
          case "blocked": return json({ error: "Your Aurora AI account is paused.", blocked: true }, 403);
          case "project": return json({ error: "Project not found" }, 404);
          default: return json({ error: "Couldn't take that file." }, 400);
        }
      }
      const m = st.media as Media;
      try {
        if (m.store === "r2" && m.parts > 1) {
          const r = await r2Fetch(r2()!, "POST", m.path, { uploads: "" }, "", { "content-type": mime });
          const uploadId = r.ok ? xmlTag(await r.text(), "UploadId") : null;
          if (!uploadId) throw new Fail(502, `r2 multipart start ${r.status}`);
          await admin.from("vstudio_media").update({ upload_id: uploadId }).eq("id", m.id);
          m.upload_id = uploadId;
        }
        const links = await uploadLinks(admin, m, Array.from({ length: m.parts }, (_, n) => n));
        return json({ media: mediaView(m), store: m.store, part_bytes: m.store === "r2" ? R2_PART : SUPABASE_PART, links });
      } catch (e) {
        await admin.from("vstudio_media").delete().eq("id", m.id);
        console.error("upload links:", clean(e));
        return json({ error: "Couldn't start the upload. Please try again." }, 500);
      }
    }

    if (action === "upload_urls") {
      const { data } = await admin.from("vstudio_media").select("*").eq("id", String(body?.media ?? "")).eq("user_id", user.id).eq("status", "uploading").maybeSingle();
      if (!data) return json({ error: "That upload has ended. Start it again." }, 404);
      const parts = (Array.isArray(body?.parts) ? body.parts : []).map(Number).filter((n: number) => Number.isInteger(n)).slice(0, 200);
      return json({ links: await uploadLinks(admin, data as Media, parts) });
    }

    if (action === "upload_extra") {
      const m = await (async () => { const { data } = await admin.from("vstudio_media").select("*").eq("id", String(body?.media ?? "")).eq("user_id", user.id).maybeSingle(); return data as Media | null; })();
      if (!m) return json({ error: "Not found" }, 404);
      const what = body?.what === "thumb" ? "thumb" : "proxy";
      const bytes = Number(body?.bytes);
      const max = what === "thumb" ? 2 << 20 : Math.min(300 << 20, m.store === "supabase" ? SUPABASE_PART : 300 << 20);
      if (!Number.isFinite(bytes) || bytes <= 0 || bytes > max) return json({ error: "too big", skip: true }, 413);
      const path = `${m.path}.${what}`;
      return json({ url: await singleLink(admin, m.store, path) });
    }

    if (action === "upload_done") {
      const { data } = await admin.from("vstudio_media").select("*").eq("id", String(body?.media ?? "")).eq("user_id", user.id).maybeSingle();
      const m = data as Media | null;
      if (!m) return json({ error: "That upload has ended. Start it again." }, 404);
      const reject = async (msg: string, status = 400) => { await deleteMedia(admin, m); return json({ error: msg }, status); };
      if (m.status === "uploading") {
        if (m.store === "r2" && m.upload_id) {
          const etags = (Array.isArray(body?.etags) ? body.etags : []).filter((e: { n?: number; etag?: string }) => Number.isInteger(e?.n) && typeof e?.etag === "string")
            .map((e: { n: number; etag: string }) => ({ n: e.n + 1, etag: e.etag.slice(0, 200) }));
          if (etags.length !== m.parts) return reject("The upload didn't finish. Please try again.");
          const r = await r2Fetch(r2()!, "POST", m.path, { uploadId: m.upload_id }, completeXml(etags), { "content-type": "application/xml" });
          if (!r.ok) { console.error("r2 complete", r.status, clean(await r.text())); return reject("The upload didn't finish. Please try again.", 502); }
        }
        const size = await storedBytes(admin, m);
        if (size !== m.bytes) return reject("The upload didn't finish whole. Please try again.");
        const head = await firstBytes(admin, m.store, partPath(m.path, 0, m.parts), m.source === "export" ? Math.min(m.bytes, 1 << 20) : 64);
        if (!kindFits(m.kind as "video" | "image" | "audio", sniff(head))) return reject("That file isn't a video, picture or sound file the studio can use.", 415);
        if (m.source === "export" && m.kind === "video") {
          const s = mp4Size(head);
          if (!s) return reject("Exports are saved as MP4 files with their header first.", 415);
          if (!withinHeight(s, limits.max_height)) return reject(`Your plan saves exports up to ${limits.max_height === 2160 ? "4K" : `${limits.max_height}p`}.`, 403);
        }
      }
      // what the app measured on the device (shown in the media bin)
      const meta = body?.meta ?? {};
      const num = (v: unknown, max: number) => Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : null;
      const peaks = Array.isArray(meta.peaks) ? meta.peaks.slice(0, 2000).map((v: unknown) => Math.max(0, Math.min(1, Math.round(Number(v) * 1000) / 1000 || 0))) : null;
      const patch: Record<string, unknown> = { status: "ready", duration: num(meta.duration, 86400), width: num(meta.width, 16384), height: num(meta.height, 16384),
        has_audio: typeof meta.has_audio === "boolean" ? meta.has_audio : null };
      if (peaks) patch.peaks = peaks;
      for (const what of ["proxy", "thumb"] as const) {
        if (body?.[what] !== true) continue;
        const path = `${m.path}.${what}`;
        const probe = { ...m, path, parts: 1, upload_id: null } as Media;
        const got = await storedBytes(admin, probe);
        if (got && got <= (what === "thumb" ? 2 << 20 : 300 << 20)) { patch[`${what}_path`] = path; if (what === "proxy") patch.proxy_bytes = got; }
      }
      const { data: done } = await admin.from("vstudio_media").update(patch).eq("id", m.id).select("*").single();
      return json({ media: mediaView(done as Media) });
    }

    if (action === "urls") {
      const project = await ownProject(body?.project);
      if (!project) return json({ error: "Project not found" }, 404);
      const only = Array.isArray(body?.media) ? body.media.filter((x: unknown) => typeof x === "string" && UUID.test(x as string)).slice(0, 500) : null;
      let q = admin.from("vstudio_media").select("*").eq("project_id", project.id).eq("user_id", user.id).eq("status", "ready");
      if (only?.length) q = q.in("id", only);
      const { data } = await q;
      const out: Record<string, { parts: string[]; proxy: string | null; thumb: string | null }> = {};
      for (const m of (data ?? []) as Media[]) {
        const paths = Array.from({ length: m.parts }, (_, n) => partPath(m.path, n, m.parts));
        const extra = [m.proxy_path, m.thumb_path].filter(Boolean) as string[];
        const links = await readLinks(admin, m.store, [...paths, ...extra]);
        out[m.id] = { parts: links.slice(0, paths.length), proxy: m.proxy_path ? links[paths.length] : null,
          thumb: m.thumb_path ? links[paths.length + (m.proxy_path ? 1 : 0)] : null };
      }
      return json({ urls: out, expires_in: LINK_SECONDS });
    }

    if (action === "media_delete") {
      const { data } = await admin.from("vstudio_media").select("*").eq("id", String(body?.media ?? "")).eq("user_id", user.id).maybeSingle();
      if (!data) return json({ ok: true });
      await deleteMedia(admin, data as Media);
      return json({ ok: true });
    }

    if (action === "project_delete") {
      const id = String(body?.project ?? "");
      if (!UUID.test(id)) return json({ error: "Bad request" }, 400);
      const { data: p } = await admin.from("vstudio_projects").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
      if (!p) return json({ ok: true });
      const { data: media } = await admin.from("vstudio_media").select("*").eq("project_id", id);
      for (const m of (media ?? []) as Media[]) await deleteMedia(admin, m);
      await admin.from("vstudio_projects").delete().eq("id", id).eq("user_id", user.id);
      return json({ ok: true });
    }

    // ---------------------------------------------------------------- AI tools
    if (action === "ai_start") {
      const project = await ownProject(body?.project);
      if (!project) return json({ error: "Project not found" }, 404);
      const tool = String(body?.tool ?? "");
      const { data: t } = await admin.from("vstudio_tools").select("*").eq("id", tool).eq("enabled", true).maybeSingle();
      if (!t || t.unit === "minute" || t.unit === "chars500") return json({ error: "That tool isn't available." }, 400);
      if (limits.ai_level < (t.min_plan === "lite" ? 1 : 2)) {
        return json({ error: `${t.name} comes with Aurora AI ${t.min_plan === "lite" ? "Lite" : "Pro"}. Upgrade to use it.`, upgrade: true, plan: limits.plan, needs: t.min_plan }, 403);
      }
      if (!env("OPENROUTER_API_KEY")) return json({ error: `${t.name} isn't set up on the server yet.`, not_ready: true }, 503);
      const prompt = typeof body?.prompt === "string" ? body.prompt.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 2000) : "";
      // deno-lint-ignore no-explicit-any
      let model: any = null; let units = 1; let req: Record<string, unknown>;
      if (t.unit === "model") {
        const { data: mm } = await admin.from("ai_media_models").select("*").eq("id", String(body?.model ?? "")).eq("kind", "video").eq("enabled", true).maybeSingle();
        model = mm;
        if (!model || model.provider !== "openrouter" || !VIDEO_CAPS[model.provider_model]) return json({ error: "Choose a video model." }, 400);
        const s = (model.settings ?? {}) as { duration?: number; resolution?: string; audio?: boolean };
        req = { model: model.provider_model, prompt: prompt || (tool === "extend" ? "Continue this shot naturally, same scene, same style." : ""),
          aspect_ratio: aspectFor(project.aspect, VIDEO_CAPS[model.provider_model].aspects) };
        if (!req.prompt) return json({ error: "Describe the clip." }, 400);
        if (typeof s.duration === "number") req.duration = s.duration;
        if (s.resolution) req.resolution = s.resolution;
        if (typeof s.audio === "boolean") req.generate_audio = s.audio;
        if (tool === "image_video" || tool === "extend") {
          const frame = await mediaOf(admin, user.id, body?.frame);
          if (!frame || frame.kind !== "image" || frame.project_id !== project.id) return json({ error: "Pick a picture or a frame first." }, 400);
          if (!takesFrame(model.provider_model)) return json({ error: `${model.name} can't start from a picture. Choose another model.` }, 400);
          const [u] = await readLinks(admin, frame.store, [partPath(frame.path, 0, frame.parts)]);
          req.frame_images = [{ type: "image_url", image_url: { url: u }, frame_type: "first_frame" }];
        }
      } else {
        const src = await mediaOf(admin, user.id, body?.source);
        if (!src || src.kind !== "video" || src.project_id !== project.id || src.parts !== 1) return json({ error: "Pick a video clip first." }, 400);
        // the length is read from the file itself (the clip the app cut for this tool), not from what the app says
        const secs = mp4Duration(await firstBytes(admin, src.store, src.path, Math.min(src.bytes, 2 << 20)));
        if (!secs) return json({ error: "Couldn't read that clip's length. Try the tool again." }, 400);
        units = unitsFor(t.unit, { seconds: secs });
        if (units > t.max_units) return json({ error: `${t.name} works on clips up to ${t.max_units} seconds. Split the clip first.` }, 400);
        if (tool === "replace_bg" && !prompt) return json({ error: "Describe the new background." }, 400);
        const [u] = await readLinks(admin, src.store, [src.path]);
        const ref = [{ type: "video_url", video_url: { url: u } }];
        if (tool.startsWith("upscale")) {
          const target = tool === "upscale_4k" ? 2160 : 1080;
          const short = Math.min(Number(src.width ?? 0) || 720, Number(src.height ?? 0) || 720);
          req = { model: t.provider_model, input_references: ref, upscale_factor: Math.max(1, Math.min(4, Math.round((target / short) * 100) / 100)) };
        } else req = { model: t.provider_model, task: "edit", prompt: editPrompt(tool, prompt), input_references: ref };
      }
      const { data: ch, error } = await admin.rpc("_vstudio_charge", { p_user: user.id, p_tool: tool, p_units: units, p_model: model?.id ?? null });
      if (error || !ch) { console.error("charge failed:", clean(error?.message)); return json({ error: "Couldn't count your credits just now. Please try again." }, 500); }
      if (!ch.ok) return chargeError(ch);
      const { data: row, error: insErr } = await admin.from("vstudio_jobs").insert({ user_id: user.id, project_id: project.id, tool, model: model?.id ?? null,
        prompt: prompt.slice(0, 2000), units, credits: ch.cost, tx: ch.tx }).select("*").single();
      if (insErr || !row) { await refund(admin, ch.tx, "job not saved"); return json({ error: "Couldn't start that just now. Your credits were given back." }, 500); }
      const j = row as Job;
      try {
        const r = await fetch(`${OPENROUTER}/videos`, { method: "POST", headers: { ...orHeaders(), "Idempotency-Key": j.id }, body: JSON.stringify({ ...req, user: j.id }), signal: AbortSignal.timeout(60000) });
        if (!r.ok) throw new Fail(r.status, `openrouter ${r.status} ${clean(await r.text())}`);
        const s = await r.json();
        if (typeof s?.id !== "string" || !/^[\w.-]{4,200}$/.test(s.id)) throw new Fail(502, "no job id");
        await admin.from("vstudio_jobs").update({ provider_job: s.id, updated_at: new Date().toISOString() }).eq("id", j.id);
        j.provider_job = s.id;
      } catch (e) {
        const reason = reasonFor(e instanceof Fail ? e.status : 500, model?.name ?? t.name);
        await failJob(admin, j, reason, clean(e));
        return json({ error: reason, refunded: true }, 502);
      }
      return json({ job: jobView(j), account: { available: ch.available, plan_left: ch.plan_left, topup_credits: ch.topup_credits, period_credits: ch.period_credits } });
    }

    if (action === "ai_status") {
      const id = String(body?.id ?? "");
      if (!UUID.test(id)) return json({ error: "Bad request" }, 400);
      const { data } = await admin.from("vstudio_jobs").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
      let j = data as Job | null;
      if (!j) return json({ error: "Not found" }, 404);
      if (j.status === "running" || j.status === "saving") {
        await pollJob(admin, j);
        j = ((await admin.from("vstudio_jobs").select("*").eq("id", id).maybeSingle()).data as Job) ?? j;
      }
      let media = null;
      if (j.status === "done" && j.result_media) {
        const { data: m } = await admin.from("vstudio_media").select("*").eq("id", j.result_media).maybeSingle();
        if (m) media = mediaView(m as Media);
      }
      return json({ job: jobView(j), media });
    }

    if (action === "captions" || action === "tts") {
      const project = await ownProject(body?.project);
      if (!project) return json({ error: "Project not found" }, 404);
      const tool = action;
      let units: number; let wav: Uint8Array | null = null; let text = ""; let voice = "Kore";
      if (action === "captions") {
        const audio = typeof body?.audio === "string" ? body.audio : "";
        if (!audio || audio.length > 28_000_000) return json({ error: "Send up to 10 minutes of sound at a time." }, 413);
        try { wav = b64(audio); } catch { return json({ error: "Bad audio" }, 400); }
        if (wav.length < 44 || String.fromCharCode(...wav.subarray(8, 12)) !== "WAVE") return json({ error: "Bad audio" }, 400);
        const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
        const perSecond = dv.getUint32(28, true) || 32000;   // byte rate from the WAV header
        const secs = Math.max(0, (wav.length - 44) / perSecond);
        units = unitsFor("minute", { seconds: secs });
      } else {
        text = typeof body?.text === "string" ? body.text.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, 5000) : "";
        if (!text) return json({ error: "Type what to say." }, 400);
        voice = VOICES.includes(body?.voice) ? body.voice : "Kore";
        units = unitsFor("chars500", { chars: text.length });
      }
      const { data: ch, error } = await admin.rpc("_vstudio_charge", { p_user: user.id, p_tool: tool, p_units: units, p_model: null });
      if (error || !ch) return json({ error: "Couldn't count your credits just now. Please try again." }, 500);
      if (!ch.ok) return chargeError(ch);
      const { data: row } = await admin.from("vstudio_jobs").insert({ user_id: user.id, project_id: project.id, tool, prompt: text.slice(0, 2000), units, credits: ch.cost, tx: ch.tx }).select("*").single();
      const j = row as Job;
      const account = { available: ch.available, plan_left: ch.plan_left, topup_credits: ch.topup_credits, period_credits: ch.period_credits };
      try {
        if (action === "captions") {
          const lang = ["en", "sw"].includes(body?.lang) ? body.lang : "auto";
          const offset = Number.isFinite(Number(body?.offset)) ? Number(body.offset) : 0;
          const r = await transcribe(wav!, lang, offset);
          await admin.from("vstudio_jobs").update({ status: "done", updated_at: new Date().toISOString() }).eq("id", j.id);
          return json({ words: r.words, by: r.by, account });
        }
        const out = await speak(text, voice);
        const m = await saveMade(admin, user.id, project.id, "audio", "tts", `Voice (${voice}): ${text}`.slice(0, 120), "audio/wav", out,
          { duration: (out.length - 44) / 48000, has_audio: true });
        await admin.from("vstudio_jobs").update({ status: "done", result_media: m.id, updated_at: new Date().toISOString() }).eq("id", j.id);
        return json({ media: mediaView(m), account });
      } catch (e) {
        const reason = reasonFor(e instanceof Fail ? e.status : 500, action === "captions" ? "Auto captions" : "Text to speech");
        await failJob(admin, j, reason, clean(e));
        return json({ error: reason, refunded: true }, 502);
      }
    }

    if (action === "cleanup" || action === "r2_cors") {
      if (!limits.admin) return json({ error: "Admins only" }, 403);
      if (action === "cleanup") return json({ removed: await cleanup(admin) });
      const R = r2();
      if (!R) return json({ error: "R2 isn't set up" }, 400);
      const xml = corsXml(["https://auroraprime.co.ke", "https://www.auroraprime.co.ke", "https://aurora-empire.vercel.app", "capacitor://localhost", "https://localhost"]);
      const r = await r2Fetch(R, "PUT", "", { cors: "" }, xml, { "content-type": "application/xml" });
      return json({ ok: r.ok, status: r.status });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("aurora-studio:", clean(e));
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
