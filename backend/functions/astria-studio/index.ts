/**
 * Astria Studio: Aurora AI's music studio for Pro, Ultra and Max members (and Primegram admins). Deploy with
 * verify_jwt = false: the person's Supabase session is checked here with Supabase Auth, as aurora-ai-create does.
 * Every action, the model list included, first checks on the server that the person may use the studio
 * (_ai_studio_access, inside each _studio_* database function): Free and Lite get { upgrade: true, needs: "pro" }.
 *
 *   { action: "list" }                                   your projects
 *   { action: "get", id }                                one project, with signed links for its audio (1 day)
 *   { action: "create", project }                        a new project ({ name, bpm, key_root, scale, time_sig, doc, lyrics })
 *   { action: "save", id, version, project }             saves it; a newer version saved elsewhere comes back as a conflict
 *   { action: "rename", id, name }  { action: "duplicate", id, name }  { action: "delete", id }
 *   { action: "upload", project_id, mime }               a signed upload for a microphone recording into this project
 *   { action: "sign", project_id, rec: [paths], gen: [job ids] }   signed links for audio added since the project was opened
 *   { action: "models" }                                 the Create music models with credits, plan and whether Google lists them now
 *   { action: "generate", ...GenInput }                  checks the hourly limit, builds the prompt from the project (tempo, key,
 *                                                        lyrics) and makes it with aurora-ai-create, which charges the model's
 *                                                        credits and gives them back if making it fails
 *   { action: "status", id }                             a generation's state (asked of aurora-ai-create)
 *   { action: "jobs", project_id }                       the project's generations
 *   { action: "placed", id }                             a generation was put on the timeline
 *
 * Keys stay on the server: GEMINI_API_KEY is only read to ask Google which Lyria models it offers (free).
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { audioRefs, buildPrompt, cleanDoc, cleanGen, cleanLyrics, cleanMeta, cleanName, Invalid, isUuid, recType } from "../_shared/astria-studio.ts";
import { clean, GEMINI } from "../_shared/aurora-ai-media.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const REC = "astria-studio";
const GEN = "aurora-ai-media";
const SIGN_SECONDS = 24 * 3600;
const MAX_BODY = 2_500_000;

type R = { ok: boolean; reason?: string; [k: string]: unknown };

/** The answer for a database function that said no. */
function refused(r: R) {
  switch (r.reason) {
    case "signin": return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
    case "blocked": return json({ error: "Your Aurora AI account is paused.", blocked: true, until: r.until ?? null, note: r.note ?? null }, 403);
    case "pro": return json({ error: "Astria Studio comes with Aurora AI Pro. Upgrade to Pro to open it.", upgrade: true, plan: r.plan, needs: "pro" }, 403);
    case "missing": return json({ error: "That project isn't there. It may have been deleted." }, 404);
    case "limit": return json({ error: "You have 200 projects, the most you can keep. Delete one to make another." }, 409);
    case "hourly": return json({ error: "You've made 30 songs in the studio in the last hour. Try again a little later." }, 429);
    case "conflict": return json({ error: "This project was saved somewhere else since you opened it.", conflict: true, version: r.version, updated_at: r.updated_at }, 409);
    default: return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

async function rpc(admin: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<R> {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return (data ?? { ok: false }) as R;
}

/** Signed links for recordings (only under the person's own folder) and their own finished generations. */
async function sign(admin: SupabaseClient, uid: string, rec: string[], gen: string[]) {
  const urls: Record<string, string> = {};
  const mine = rec.filter((p) => typeof p === "string" && p.startsWith(`${uid}/`) && !p.includes("..")).slice(0, 500);
  if (mine.length) {
    const { data } = await admin.storage.from(REC).createSignedUrls(mine, SIGN_SECONDS);
    for (const d of data ?? []) if (d.signedUrl && d.path) urls[d.path] = d.signedUrl;
  }
  const ids = gen.filter(isUuid).slice(0, 500);
  if (ids.length) {
    const r = await rpc(admin, "_studio_jobs", { p_uid: uid, p_jobs: ids });
    const jobs = (r.jobs ?? []) as { id: string; path: string }[];
    if (jobs.length) {
      const { data } = await admin.storage.from(GEN).createSignedUrls(jobs.map((j) => j.path), SIGN_SECONDS);
      const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
      for (const j of jobs) { const u = byPath.get(j.path); if (u) urls[j.id] = u; }
    }
  }
  return urls;
}

/** Every file in a project's recordings folder. */
async function folder(admin: SupabaseClient, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for (let off = 0; off < 5000; off += 1000) {
    const { data, error } = await admin.storage.from(REC).list(prefix, { limit: 1000, offset: off });
    if (error || !data?.length) break;
    out.push(...data.filter((f) => f.id).map((f) => `${prefix}/${f.name}`));
    if (data.length < 1000) break;
  }
  return out;
}

// ---------------------------------------------------------------- which Lyria models Google offers now (free list, kept 30 minutes)
let listed: { at: number; ids: Set<string> | null } = { at: 0, ids: null };
async function googleModels(): Promise<Set<string> | null> {
  if (Date.now() - listed.at < 30 * 60000) return listed.ids;
  const k = Deno.env.get("GEMINI_API_KEY") ?? "";
  let ids: Set<string> | null = null;
  if (k) {
    try {
      const r = await fetch(`${GEMINI}/models?pageSize=1000`, { headers: { "x-goog-api-key": k }, signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        const j = await r.json();
        ids = new Set(((j?.models ?? []) as { name?: string }[]).map((m) => String(m?.name ?? "").replace(/^models\//, "")));
      }
    } catch { /* unknown: the models stay usable, and a failed generation is refunded */ }
  }
  listed = { at: Date.now(), ids };
  return ids;
}

/** Asks aurora-ai-create, with the person's own session, so credits are charged and refunded exactly as in Create music. */
async function create(auth: string, body: Record<string, unknown>) {
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/aurora-ai-create`, {
    method: "POST", signal: AbortSignal.timeout(60000),
    headers: { "Content-Type": "application/json", Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
    body: JSON.stringify(body),
  });
  // deno-lint-ignore no-explicit-any
  const j: any = await r.json().catch(() => ({}));
  return { status: r.status, body: j };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "That project is too big to save." }, 413);
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: "That project is too big to save." }, 413);
    // deno-lint-ignore no-explicit-any
    let body: any;
    try { body = JSON.parse(raw); } catch { return json({ error: "Bad request" }, 400); }
    if (!body || typeof body !== "object") return json({ error: "Bad request" }, 400);
    const action = String(body.action ?? "");

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const auth = req.headers.get("Authorization") ?? "";
    const session = auth.replace(/^Bearer\s+/i, "");
    if (!session) return json({ error: "Sign in with your Primegram X account to use Astria Studio.", signin: true }, 401);
    const { data: who, error: whoErr } = await admin.auth.getUser(session);
    const user = who?.user as { id: string; is_anonymous?: boolean } | undefined;
    if (whoErr || !user || user.is_anonymous) return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
    const uid = user.id;

    switch (action) {
      case "access": {
        const r = await rpc(admin, "_ai_studio_access", { p_uid: uid });
        return r.ok ? json({ ok: true, plan: r.plan, admin: r.admin }) : refused(r);
      }
      case "list": {
        const r = await rpc(admin, "_studio_list", { p_uid: uid });
        return r.ok ? json({ projects: r.projects }) : refused(r);
      }
      case "get": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_get", { p_uid: uid, p_id: body.id });
        if (!r.ok) return refused(r);
        const p = r.project as { doc: { clips?: unknown[] } };
        const refs = audioRefs({ clips: (Array.isArray(p.doc?.clips) ? p.doc.clips : []) as { kind: string; audio?: { src: string; ref: string } }[] });
        return json({ project: p, urls: await sign(admin, uid, refs.rec, refs.gen) });
      }
      case "create": {
        const p = body.project ?? {};
        const meta = cleanMeta(p);
        // the project's id is made by the database, so the first save checks recordings against it; a new project has none
        const doc = cleanDoc({ ...(p.doc ?? {}), clips: [] }, uid, "00000000-0000-0000-0000-000000000000");
        const r = await rpc(admin, "_studio_create", { p_uid: uid, p_name: meta.name, p_bpm: meta.bpm, p_key: meta.key_root, p_scale: meta.scale,
          p_time_sig: meta.time_sig, p_doc: doc, p_lyrics: cleanLyrics(p.lyrics) });
        return r.ok ? json({ project: r.project }) : refused(r);
      }
      case "save": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const version = body.version === null ? null : Number.isInteger(body.version) ? body.version : NaN;
        if (Number.isNaN(version)) return json({ error: "Bad request" }, 400);
        const p = body.project ?? {};
        const meta = cleanMeta(p);
        const doc = cleanDoc(p.doc, uid, body.id);
        const r = await rpc(admin, "_studio_save", { p_uid: uid, p_id: body.id, p_version: version, p_name: meta.name, p_bpm: meta.bpm,
          p_key: meta.key_root, p_scale: meta.scale, p_time_sig: meta.time_sig, p_doc: doc, p_lyrics: cleanLyrics(p.lyrics) });
        return r.ok ? json({ version: r.version, updated_at: r.updated_at }) : refused(r);
      }
      case "rename": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_rename", { p_uid: uid, p_id: body.id, p_name: cleanName(body.name) });
        return r.ok ? json({ project: r.project }) : refused(r);
      }
      case "duplicate": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_duplicate", { p_uid: uid, p_id: body.id, p_name: cleanName(body.name) });
        if (!r.ok) return refused(r);
        const np = r.project as { id: string };
        let missing = 0;
        for (const path of await folder(admin, `${uid}/${body.id}`)) {
          const to = path.replace(`${uid}/${body.id}/`, `${uid}/${np.id}/`);
          const { error } = await admin.storage.from(REC).copy(path, to);
          if (error) { missing++; console.error("copy recording:", clean(error.message)); }
        }
        return json({ project: np, missing });
      }
      case "delete": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_delete", { p_uid: uid, p_id: body.id });
        if (!r.ok) return refused(r);
        const files = await folder(admin, `${uid}/${body.id}`);
        for (let i = 0; i < files.length; i += 100) {
          const { error } = await admin.storage.from(REC).remove(files.slice(i, i + 100));
          if (error) console.error("remove recordings:", clean(error.message));
        }
        return json({ ok: true });
      }
      case "upload": {
        if (!isUuid(body.project_id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_get", { p_uid: uid, p_id: body.project_id });
        if (!r.ok) return refused(r);
        const t = recType(body.mime);
        const path = `${uid}/${body.project_id}/${crypto.randomUUID()}.${t.ext}`;
        const { data, error } = await admin.storage.from(REC).createSignedUploadUrl(path);
        if (error || !data) { console.error("upload url:", clean(error?.message)); return json({ error: "Couldn't get ready to save the recording. Please try again." }, 500); }
        return json({ bucket: REC, path, token: data.token, mime: t.mime });
      }
      case "sign": {
        if (!isUuid(body.project_id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_get", { p_uid: uid, p_id: body.project_id });
        if (!r.ok) return refused(r);
        const rec = (Array.isArray(body.rec) ? body.rec : []).filter((p: unknown) => typeof p === "string" && p.startsWith(`${uid}/${body.project_id}/`));
        return json({ urls: await sign(admin, uid, rec, Array.isArray(body.gen) ? body.gen : []) });
      }
      case "models": {
        const a = await rpc(admin, "_ai_studio_access", { p_uid: uid });
        if (!a.ok) return refused(a);
        const { data } = await admin.from("ai_media_models").select("id,name,maker,provider,provider_model,min_plan,credits,sort,tagline,enabled")
          .eq("kind", "music").order("sort");
        const ids = await googleModels();
        const key = !!Deno.env.get("GEMINI_API_KEY");
        return json({ models: (data ?? []).map((m) => {
          let note: string | null = null;
          if (!m.enabled) note = "Switched off by Aurora AI for now.";
          else if (m.provider !== "google") note = "Not available in the studio.";
          else if (!key) note = "Not set up on the server yet.";
          else if (ids && !ids.has(m.provider_model)) note = "Google isn't offering this model right now.";
          return { id: m.id, name: m.name, maker: m.maker, credits: m.credits, min_plan: m.min_plan, tagline: m.tagline, sort: m.sort,
            fixed_seconds: m.provider_model === "lyria-3-clip-preview" ? 30 : null, available: !note, note };
        }) });
      }
      case "generate": {
        const g = cleanGen(body);
        const chk = await rpc(admin, "_studio_gen_check", { p_uid: uid, p_project: g.project_id });
        if (!chk.ok) return refused(chk);
        const { data: m } = await admin.from("ai_media_models").select("id,kind,provider_model,enabled").eq("id", g.model).maybeSingle();
        if (!m || m.kind !== "music" || !m.enabled) return json({ error: "That model isn't available." }, 400);
        const prompt = buildPrompt(g, chk as unknown as { bpm: number; key_root: string; scale: string; time_sig: string; lyrics: string },
          m.provider_model === "lyria-3-clip-preview" ? 30 : null);
        const r = await create(auth, { action: "create", model: g.model, prompt });
        if (r.status !== 200 || !r.body?.job?.id) return json(r.body && typeof r.body === "object" ? r.body : { error: "Couldn't start that just now." }, r.status === 200 ? 502 : r.status);
        const link = await rpc(admin, "_studio_gen_link", { p_uid: uid, p_job: r.body.job.id, p_project: g.project_id, p_track: g.track_id, p_target: g.target });
        if (!link.ok) console.error("studio link failed for job", r.body.job.id);
        return json({ job: { ...r.body.job, track_id: g.track_id, target: g.target, placed: false }, account: r.body.account ?? null });
      }
      case "status": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const a = await rpc(admin, "_ai_studio_access", { p_uid: uid });
        if (!a.ok) return refused(a);
        const r = await create(auth, { action: "status", id: body.id });
        return json(r.body, r.status);
      }
      case "jobs": {
        if (!isUuid(body.project_id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_gen_list", { p_uid: uid, p_project: body.project_id });
        if (!r.ok) return refused(r);
        const jobs = r.jobs as { id: string; status: string; path: string | null }[];
        const urls = await sign(admin, uid, [], jobs.filter((j) => j.status === "done").map((j) => j.id));
        return json({ jobs: jobs.map(({ path: _p, ...j }) => ({ ...j, url: urls[j.id] ?? null })) });
      }
      case "placed": {
        if (!isUuid(body.id)) return json({ error: "Bad request" }, 400);
        const r = await rpc(admin, "_studio_gen_placed", { p_uid: uid, p_job: body.id });
        return r.ok || r.reason === undefined ? json({ ok: true }) : refused(r);
      }
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof Invalid) return json({ error: e.message }, 400);
    console.error("astria-studio:", clean(e));
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
