/**
 * Aurora AI: Create image, Create video and Create music. Deploy with verify_jwt = false: the person's Supabase
 * session is checked here with Supabase Auth, as aurora-ai-chat does.
 *
 *   { action: "models" }                 the media models (ai_media_models) in their order, each with ready: its provider
 *                                        key is set on the server. No sign-in needed.
 *   { action: "create", model, prompt }  takes the model's credits (_ai_media_charge), saves a job and starts it:
 *                                        video at OpenRouter's Videos API (polled later), pictures at OpenRouter's chat
 *                                        completions, Ideogram at Ideogram's API, music at Gemini's Interactions API (Lyria),
 *                                        in the background. Returns the job.
 *   { action: "status", id }             the person's own job; a running video is asked about at OpenRouter, and when it is
 *                                        ready it is copied into the private bucket aurora-ai-media. A done job has a
 *                                        signed link (7 days). A failed job's credits are given back (ai_credit_refund).
 *   { action: "list" }                   the person's last 30 creations.
 *   { action: "check" }                  admins only: asks each provider's free model list whether every model is listed
 *                                        (costs nothing; nothing is made).
 *
 * Keys (Supabase secrets, never logged or sent to the app): OPENROUTER_API_KEY, GEMINI_API_KEY, IDEOGRAM_API_KEY.
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  clean, cleanPrompt, extFor, findAudio, findImage, fromDataUrl, geminiPending, GEMINI, IDEOGRAM, imageBody, isOpenRouterUrl,
  KEY_NAME, type MediaModel, OPENROUTER, otherModalities, reasonFor, videoBody, videoDone, videoFailed,
} from "../_shared/aurora-ai-media.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = "aurora-ai-media";
const SIGN_SECONDS = 7 * 24 * 3600;
const key = (provider: string) => Deno.env.get(KEY_NAME[provider] ?? "") ?? "";
const orHeaders = () => ({ Authorization: `Bearer ${key("openrouter")}`, "Content-Type": "application/json",
  "HTTP-Referer": "https://auroraprime.co.ke/ai/", "X-Title": "Aurora AI" });

type Job = { id: string; user_id: string; model: string; kind: string; prompt: string; status: string; provider_job: string | null;
  path: string | null; mime: string | null; lyrics: string | null; tx: number | null; credits: number; error: string | null; created_at: string; updated_at: string };

class Fail extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function getModel(admin: SupabaseClient, id: string): Promise<MediaModel | null> {
  const { data } = await admin.from("ai_media_models").select("*").eq("id", id).maybeSingle();
  return (data as MediaModel | null) ?? null;
}

/** What the app shows for a job (a signed link once it is done; never the provider's job id). */
async function view(admin: SupabaseClient, j: Job) {
  let url: string | null = null;
  if (j.status === "done" && j.path) {
    const { data } = await admin.storage.from(BUCKET).createSignedUrl(j.path, SIGN_SECONDS);
    url = data?.signedUrl ?? null;
  }
  return { id: j.id, model: j.model, kind: j.kind, prompt: j.prompt, status: j.status === "saving" ? "running" : j.status, url, mime: j.mime,
    lyrics: j.lyrics, credits: j.credits, error: j.error, created_at: j.created_at };
}

async function refund(admin: SupabaseClient, j: Job, why: string) {
  if (j.tx === null) return;
  try { await admin.rpc("ai_credit_refund", { p_tx: j.tx, p_note: why.slice(0, 200) }); } catch (e) { console.error("refund failed:", clean(e)); }
}

async function fail(admin: SupabaseClient, j: Job, reason: string, log: string) {
  console.error(`create ${j.kind} ${j.model} failed:`, log);
  const { data } = await admin.from("ai_media_jobs").update({ status: "failed", error: reason, updated_at: new Date().toISOString() })
    .eq("id", j.id).in("status", ["running", "saving"]).select("id");
  if (data?.length) await refund(admin, j, `${j.kind} failed`);   // once: only the call that marked it failed gives back
}

async function save(admin: SupabaseClient, j: Job, bytes: Uint8Array, mime: string, lyrics: string | null = null) {
  if (!bytes.length) throw new Fail(502, "empty file");
  const path = `${j.user_id}/${j.id}.${extFor(mime)}`;
  const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
  if (up.error) throw new Fail(500, `storage: ${up.error.message}`);
  await admin.from("ai_media_jobs").update({ status: "done", path, mime, lyrics, error: null, updated_at: new Date().toISOString() }).eq("id", j.id);
}

/** Downloads a link the provider gave (an OpenRouter one with the key, any other https one without). */
async function download(u: string, withKey: boolean): Promise<{ bytes: Uint8Array; mime: string }> {
  const r = await fetch(u, { headers: withKey ? { Authorization: `Bearer ${key("openrouter")}` } : {}, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Fail(r.status, `download ${r.status}`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), mime: (r.headers.get("content-type") ?? "").split(";")[0].trim() };
}

// ---------------------------------------------------------------- pictures
async function makeImage(m: MediaModel, prompt: string): Promise<{ bytes: Uint8Array; mime: string }> {
  if (m.provider === "ideogram") {
    const fd = new FormData();
    fd.append("text_prompt", prompt);
    fd.append("rendering_speed", String((m.settings as { rendering_speed?: string }).rendering_speed ?? "TURBO"));
    const r = await fetch(`${IDEOGRAM}/v1/${m.provider_model}/generate`, { method: "POST", headers: { "Api-Key": key("ideogram") }, body: fd, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Fail(r.status, `ideogram ${r.status} ${clean(await r.text())}`);
    const j = await r.json();
    const u: string | undefined = j?.data?.[0]?.url;
    if (!u || !/^https:\/\//.test(u)) throw new Fail(502, "ideogram: no picture");
    const d = await download(u, false);
    return { bytes: d.bytes, mime: d.mime.startsWith("image/") ? d.mime : "image/png" };
  }
  let mods = (m.settings as { modalities?: string[] }).modalities ?? ["image"];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(`${OPENROUTER}/chat/completions`, { method: "POST", headers: orHeaders(), body: JSON.stringify(imageBody(m, prompt, mods)), signal: AbortSignal.timeout(180000) });
    if (r.status === 400 && attempt === 0) { mods = otherModalities(mods); continue; }
    if (!r.ok) throw new Fail(r.status, `openrouter image ${r.status} ${clean(await r.text())}`);
    const f = findImage(await r.json());
    if (!f) throw new Fail(502, "openrouter: no picture in the answer");
    if (f.data) return { bytes: f.data, mime: f.mime };
    const d = await download(f.url!, isOpenRouterUrl(f.url!));
    return { bytes: d.bytes, mime: d.mime.startsWith("image/") ? d.mime : "image/png" };
  }
  throw new Fail(400, "openrouter image refused");
}

// ---------------------------------------------------------------- music (Lyria through the Gemini API)
async function makeMusic(m: MediaModel, prompt: string): Promise<{ bytes: Uint8Array; mime: string; lyrics: string }> {
  const headers = { "x-goog-api-key": key("google"), "Content-Type": "application/json" };
  const r = await fetch(`${GEMINI}/interactions`, { method: "POST", headers, body: JSON.stringify({ model: m.provider_model, input: prompt }), signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Fail(r.status, `gemini music ${r.status} ${clean(await r.text())}`);
  // deno-lint-ignore no-explicit-any
  let j: any = await r.json();
  for (let i = 0; i < 60 && !findAudio(j) && geminiPending(j) && typeof j?.id === "string" && /^[\w./-]{4,200}$/.test(j.id); i++) {
    await new Promise((ok) => setTimeout(ok, 5000));
    const p = await fetch(`${GEMINI}/interactions/${encodeURIComponent(j.id)}`, { headers, signal: AbortSignal.timeout(30000) });
    if (!p.ok) throw new Fail(p.status, `gemini music poll ${p.status}`);
    j = await p.json();
  }
  const a = findAudio(j);
  if (!a?.data) throw new Fail(502, "gemini: no audio in the answer");
  return { bytes: a.data, mime: a.mime, lyrics: a.lyrics };
}

/** Pictures and music are made in the background; the app asks for the job's status. */
async function runNow(admin: SupabaseClient, m: MediaModel, j: Job) {
  try {
    if (m.kind === "image") { const r = await makeImage(m, j.prompt); await save(admin, j, r.bytes, r.mime); }
    else { const r = await makeMusic(m, j.prompt); await save(admin, j, r.bytes, r.mime, r.lyrics || null); }
  } catch (e) {
    await fail(admin, j, reasonFor(e instanceof Fail ? e.status : 500, m.name), clean(e));
  }
}

// ---------------------------------------------------------------- video (OpenRouter Videos API)
async function startVideo(m: MediaModel, prompt: string, jobId: string): Promise<string> {
  const r = await fetch(`${OPENROUTER}/videos`, { method: "POST", headers: { ...orHeaders(), "Idempotency-Key": jobId }, body: JSON.stringify({ ...videoBody(m, prompt), user: jobId }), signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Fail(r.status, `openrouter video ${r.status} ${clean(await r.text())}`);
  const j = await r.json();
  if (typeof j?.id !== "string" || !/^[\w.-]{4,200}$/.test(j.id)) throw new Fail(502, "openrouter video: no job id");
  return j.id;
}

async function pollVideo(admin: SupabaseClient, m: MediaModel | null, j: Job): Promise<void> {
  const name = m?.name ?? "That model";
  if (!j.provider_job) { await fail(admin, j, reasonFor(500, name), "no provider job"); return; }
  const r = await fetch(`${OPENROUTER}/videos/${encodeURIComponent(j.provider_job)}`, { headers: orHeaders(), signal: AbortSignal.timeout(30000) });
  if (r.status === 429) return;   // ask again next time
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) await fail(admin, j, reasonFor(r.status, name), `poll ${r.status}`);
    return;
  }
  const s = await r.json();
  if (videoFailed(s?.status)) { await fail(admin, j, reasonFor(400, name), `video ${s.status}: ${clean(s?.error?.message ?? s?.error ?? "")}`); return; }
  if (!videoDone(s?.status)) {
    if (Date.parse(j.created_at) < Date.now() - 45 * 60000) await fail(admin, j, reasonFor(500, name), "took over 45 minutes");
    return;
  }
  // claim the copy, so two status calls don't both download it
  const { data: claimed } = await admin.from("ai_media_jobs").update({ status: "saving", updated_at: new Date().toISOString() })
    .eq("id", j.id).or(`status.eq.running,and(status.eq.saving,updated_at.lt.${new Date(Date.now() - 5 * 60000).toISOString()})`).select("id");
  if (!claimed?.length) return;
  try {
    const links: string[] = [...(Array.isArray(s?.unsigned_urls) ? s.unsigned_urls : []), `${OPENROUTER}/videos/${encodeURIComponent(j.provider_job)}/content`];
    let got: { bytes: Uint8Array; mime: string } | null = null;
    for (const u of links) {
      if (typeof u !== "string" || !isOpenRouterUrl(u)) continue;
      try { got = await download(u, true); break; } catch (e) { console.error("video download:", clean(e)); }
    }
    if (!got) throw new Fail(502, "video download failed");
    await save(admin, j, got.bytes, got.mime.startsWith("video/") ? got.mime : "video/mp4");
  } catch (e) {
    await fail(admin, j, reasonFor(e instanceof Fail ? e.status : 500, name), clean(e));
  }
}

// ---------------------------------------------------------------- admin check (free: model lists only)
async function check(admin: SupabaseClient) {
  const { data } = await admin.from("ai_media_models").select("*").order("kind").order("sort");
  const rows = (data ?? []) as MediaModel[];
  const listed = new Map<string, Set<string>>();
  const get = async (name: string, url: string, headers: Record<string, string>, pick: (j: any) => string[]) => { // deno-lint-ignore no-explicit-any
    try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) }); listed.set(name, new Set(r.ok ? pick(await r.json()) : [])); }
    catch { listed.set(name, new Set()); }
  };
  // deno-lint-ignore no-explicit-any
  const ids = (j: any) => ((j?.data ?? j?.models ?? []) as any[]).map((x) => String(x?.id ?? x?.name ?? "").replace(/^models\//, ""));
  await Promise.all([
    get("video", `${OPENROUTER}/videos/models`, orHeaders(), ids),
    get("image", `${OPENROUTER}/models?output_modalities=image`, orHeaders(), ids),
    key("google") ? get("google", `${GEMINI}/models?pageSize=1000`, { "x-goog-api-key": key("google") }, ids) : Promise.resolve(),
  ]);
  return rows.map((m) => {
    const list = m.provider === "google" ? listed.get("google") : m.provider === "openrouter" ? listed.get(m.kind === "video" ? "video" : "image") : null;
    return { id: m.id, name: m.name, kind: m.kind, provider: m.provider, provider_model: m.provider_model, key: !!key(m.provider),
      listed: list ? list.has(m.provider_model) : null };
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    // deno-lint-ignore no-explicit-any
    let body: any = {};
    try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
    const action = String(body?.action ?? "");

    if (action === "models") {
      const { data, error } = await admin.from("ai_media_models").select("id,kind,name,maker,provider,min_plan,credits,sort,tagline,settings").eq("enabled", true).order("sort");
      if (error) return json({ error: "Couldn't load the models" }, 500);
      return json({ models: (data ?? []).map((m) => {
        const s = (m.settings ?? {}) as { duration?: number; resolution?: string; audio?: boolean };
        return { id: m.id, kind: m.kind, name: m.name, maker: m.maker, min_plan: m.min_plan, credits: m.credits, sort: m.sort, tagline: m.tagline,
          ready: !!key(m.provider), seconds: s.duration ?? null, resolution: s.resolution ?? null, sound: s.audio ?? null };
      }) });
    }

    const session = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!session) return json({ error: "Sign in with your Primegram X account to create.", signin: true }, 401);
    const { data: who, error: whoErr } = await admin.auth.getUser(session);
    const user = who?.user as { id: string; is_anonymous?: boolean } | undefined;
    if (whoErr || !user || user.is_anonymous) return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);

    if (action === "check") {
      const { data: isAdmin } = await admin.rpc("_ai_credit_admin", { p_uid: user.id });
      if (isAdmin !== true) return json({ error: "Admins only" }, 403);
      return json({ models: await check(admin) });
    }

    if (action === "list") {
      const { data } = await admin.from("ai_media_jobs").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
      return json({ jobs: await Promise.all(((data ?? []) as Job[]).map((j) => view(admin, j))) });
    }

    if (action === "status") {
      const id = String(body?.id ?? "");
      if (!UUID.test(id)) return json({ error: "Bad request" }, 400);
      const { data } = await admin.from("ai_media_jobs").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
      let j = data as Job | null;
      if (!j) return json({ error: "Not found" }, 404);
      if (j.kind === "video" && (j.status === "running" || j.status === "saving")) {
        await pollVideo(admin, await getModel(admin, j.model), j);
        j = ((await admin.from("ai_media_jobs").select("*").eq("id", id).maybeSingle()).data as Job) ?? j;
      } else if (j.status === "running" && Date.parse(j.updated_at) < Date.now() - 12 * 60000) {
        await fail(admin, j, reasonFor(500, "That model"), "background job never finished");
        j = ((await admin.from("ai_media_jobs").select("*").eq("id", id).maybeSingle()).data as Job) ?? j;
      }
      return json({ job: await view(admin, j) });
    }

    if (action === "create") {
      const prompt = cleanPrompt(body?.prompt);
      if (!prompt) return json({ error: "Describe what to make." }, 400);
      const m = await getModel(admin, String(body?.model ?? ""));
      if (!m || !m.enabled) return json({ error: "That model isn't available." }, 400);
      if (!key(m.provider)) return json({ error: `${m.name} isn't set up on the server yet.`, not_ready: true }, 503);

      const { data: ch, error } = await admin.rpc("_ai_media_charge", { p_user: user.id, p_model: m.id });
      if (error || !ch) { console.error("charge failed:", clean(error?.message)); return json({ error: "Couldn't count your credits just now. Please try again." }, 500); }
      if (!ch.ok) {
        switch (ch.reason) {
          case "model": return json({ error: `${ch.model_name} comes with Aurora AI ${ch.needs_name}. Upgrade to use it.`, upgrade: true, plan: ch.plan, needs: ch.needs }, 403);
          case "credits": return json({ error: "Out of credits, upgrade or top up", credits: true, cost: ch.cost, plan: ch.plan, available: ch.available }, 402);
          case "fast": return json({ error: "You are going a bit fast. Give Aurora a few seconds." }, 429);
          case "busy": return json({ error: "You already have 3 creations being made. Wait for one to finish." }, 429);
          case "blocked": return json({ error: "Your Aurora AI account is paused.", blocked: true, until: ch.until ?? null, note: ch.note ?? null }, 403);
          case "signin": return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
          default: return json({ error: "That model isn't available." }, 400);
        }
      }
      const { data: row, error: insErr } = await admin.from("ai_media_jobs").insert({ user_id: user.id, model: m.id, kind: m.kind, prompt, tx: ch.tx, credits: ch.cost }).select("*").single();
      if (insErr || !row) {
        try { await admin.rpc("ai_credit_refund", { p_tx: ch.tx, p_note: "job not saved" }); } catch { /* logged below */ }
        console.error("job insert failed:", clean(insErr?.message));
        return json({ error: "Couldn't start that just now. Your credits were given back." }, 500);
      }
      const j = row as Job;
      const account = { available: ch.available, plan_left: ch.plan_left, topup_credits: ch.topup_credits, period_credits: ch.period_credits };
      if (m.kind === "video") {
        try {
          const pj = await startVideo(m, prompt, j.id);
          await admin.from("ai_media_jobs").update({ provider_job: pj, updated_at: new Date().toISOString() }).eq("id", j.id);
        } catch (e) {
          const reason = reasonFor(e instanceof Fail ? e.status : 500, m.name);
          await fail(admin, j, reason, clean(e));
          return json({ error: reason, refunded: true }, e instanceof Fail && e.status === 429 ? 429 : 502);
        }
      } else {
        const work = runNow(admin, m, j);
        if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work); else await work;
      }
      const { data: now } = await admin.from("ai_media_jobs").select("*").eq("id", j.id).maybeSingle();
      return json({ job: await view(admin, (now as Job) ?? j), account });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("aurora-ai-create:", clean(e));
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
