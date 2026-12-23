/**
 * The studio's calls to the server: the aurora-studio function (uploads, links, AI tools) and the vstudio_* database
 * functions (own projects only). Errors come back as NeedSignIn / NeedPlan like the rest of Aurora AI.
 */
import { supabase } from "@/integrations/supabase/client";
import { NeedPlan, NeedSignIn, OUT_OF_CREDITS } from "@/app/chatApi";
import { noteCredits, type PlanId } from "@/app/credits";
import type { MediaInfo, Project, Word } from "./types";

const URL_ = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/aurora-studio`;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export interface Limits { plan: PlanId; plan_name: string; rank: number; admin: boolean; project_bytes: number; file_bytes: number; max_height: number; watermark: boolean; keep_days: number | null; ai_level: number; versions: boolean; blocked: boolean }
export interface Tool { id: string; name: string; min_plan: PlanId; credits: number; unit: "model" | "second" | "minute" | "chars500"; max_units: number }
export interface VideoModel { id: string; name: string; maker: string; min_plan: PlanId; credits: number; tagline: string; seconds: number | null; frame: boolean }
export interface Setup { limits: Limits; store: "r2" | "supabase"; part_bytes: number; keys: { video: boolean; captions: boolean; voice: boolean }; tools: Tool[]; voices: string[]; models: VideoModel[] }
export interface ProjectRow { id: string; name: string; aspect: Project["aspect"]; duration: number; thumb_media: string | null; created_at: string; updated_at: string; expires_at: string | null; bytes?: number }
export interface Links { parts: string[]; proxy: string | null; thumb: string | null }
export interface Job { id: string; tool: string; model: string | null; prompt: string; status: "running" | "done" | "failed"; credits: number; error: string | null; result_media: string | null; created_at: string }

export class StudioError extends Error { status: number; constructor(m: string, status = 0) { super(m); this.status = status; } }

export async function fn<T>(action: string, body: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new NeedSignIn("Sign in with your Primegram X account to use Video Studio.");
  let r: Response;
  try { r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...body }), signal }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new StudioError("You seem to be offline. Check your connection and try again."); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.signin) throw new NeedSignIn(j.error || "Sign in again to keep going.");
    if (j.credits) { noteCredits({ available: j.available ?? 0 }); throw new NeedPlan(OUT_OF_CREDITS, { reason: "credits", plan: j.plan }); }
    if (j.upgrade) throw new NeedPlan(j.error, { reason: "model", plan: j.plan, needs: j.needs });
    throw new StudioError(j.error || "Something went wrong. Please try again.", r.status);
  }
  if (j.account) noteCredits(j.account);
  return j as T;
}

const rpc = supabase.rpc.bind(supabase) as unknown as (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
async function call<T>(f: string, a?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(f, a);
  if (error) throw new StudioError(error.message.replace(/^.*?:\s*/, "") || "Something went wrong.");
  return data as T;
}

export const getSetup = () => fn<Setup>("limits");
export const myProjects = () => call<ProjectRow[]>("vstudio_my_projects");
export const createProject = (name: string, aspect: Project["aspect"]) => call<ProjectRow>("vstudio_project_create", { p_name: name, p_aspect: aspect });
export const getProject = (id: string) => call<{ project: ProjectRow & { data: Project | Record<string, never> }; media: MediaInfo[] } | null>("vstudio_project_get", { p_id: id });
export const saveProject = (id: string, data: Project, o: { name?: string; aspect?: string; duration?: number; thumb?: string | null; version?: boolean; label?: string } = {}) =>
  call<{ updated_at: string; expires_at: string | null; version: boolean }>("vstudio_project_save", { p_id: id, p_data: data, p_name: o.name ?? null, p_aspect: o.aspect ?? null,
    p_duration: o.duration ?? null, p_thumb: o.thumb ?? null, p_version: !!o.version, p_label: o.label ?? "" });
export const renameProject = (id: string, name: string) => call<boolean>("vstudio_project_rename", { p_id: id, p_name: name });
export const duplicateProject = (id: string) => call<ProjectRow>("vstudio_project_duplicate", { p_id: id });
export const deleteProject = (id: string) => fn<{ ok: boolean }>("project_delete", { project: id });
export const renameMedia = (id: string, name: string) => call<boolean>("vstudio_media_rename", { p_id: id, p_name: name });
export const deleteMedia = (id: string) => fn<{ ok: boolean }>("media_delete", { media: id });
export const listVersions = (project: string) => call<{ id: number; label: string; created_at: string }[]>("vstudio_versions_list", { p_project: project });
export const getVersion = (id: number) => call<Project | null>("vstudio_version_get", { p_id: id });
export const links = (project: string, media?: string[]) => fn<{ urls: Record<string, Links> }>("urls", { project, media });

// ---------------------------------------------------------------- AI tools
export const aiStart = (b: { project: string; tool: string; model?: string; prompt?: string; frame?: string; source?: string }) => fn<{ job: Job }>("ai_start", b);
export const aiStatus = (id: string) => fn<{ job: Job; media: MediaInfo | null }>("ai_status", { id });
export const captions = (b: { project: string; audio: string; lang: string; offset: number }) => fn<{ words: Word[]; by: string }>("captions", b);
export const tts = (b: { project: string; text: string; voice: string }) => fn<{ media: MediaInfo }>("tts", b);

// ---------------------------------------------------------------- uploads (resumable)
export interface UploadMeta { duration?: number | null; width?: number | null; height?: number | null; has_audio?: boolean | null; peaks?: number[] | null }
export interface UploadOpts {
  source?: "upload" | "voice" | "export" | "frame"; name?: string;
  onProgress?: (sent: number, total: number) => void; signal?: AbortSignal;
  meta?: UploadMeta; proxy?: Blob | null; thumb?: Blob | null;
}
const RESUME = "aurora_studio_uploads";
type Resume = { media: string; parts: number; done: Record<number, string>; at: number };
const resumeKey = (project: string, f: Blob & { name?: string; lastModified?: number }) => `${project}:${f.name ?? ""}:${f.size}:${f.lastModified ?? 0}`;
function getResume(k: string): Resume | null { try { const all = JSON.parse(localStorage.getItem(RESUME) || "{}"); const r = all[k]; return r && Date.now() - r.at < 20 * 3600000 ? r : null; } catch { return null; } }
function setResume(k: string, r: Resume | null) {
  try { const all = JSON.parse(localStorage.getItem(RESUME) || "{}"); if (r) all[k] = r; else delete all[k]; localStorage.setItem(RESUME, JSON.stringify(all)); } catch { /* private mode */ }
}

/** PUT one part with progress; resolves with its ETag (R2) or "". */
function put(url: string, body: Blob, type: string, onProgress: (n: number) => void, signal?: AbortSignal): Promise<string> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", type || "application/octet-stream");
    if (url.includes("/storage/v1/object/upload/sign/")) x.setRequestHeader("x-upsert", "true");
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok((x.getResponseHeader("ETag") ?? "").replace(/"/g, "")) : no(new StudioError(`Upload failed (${x.status})`, x.status)));
    x.onerror = () => no(new StudioError("The connection dropped during the upload."));
    x.onabort = () => no(new DOMException("Cancelled", "AbortError"));
    signal?.addEventListener("abort", () => x.abort(), { once: true });
    x.send(body);
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Uploads a file to a project: the server checks type, size and plan first; files go up in parts that are retried, and an
 * upload that stopped (closed tab, lost connection) carries on from the last finished part next time.
 */
export async function upload(project: string, file: Blob & { name?: string; lastModified?: number }, o: UploadOpts = {}): Promise<MediaInfo> {
  const key = resumeKey(project, file);
  let resume = o.source === "export" ? null : getResume(key);
  let mediaId: string, parts: number, partBytes: number; let pending: { n: number; url: string }[];
  const mime = file.type || "application/octet-stream";
  if (resume) {
    try {
      const todo = Array.from({ length: resume.parts }, (_, n) => n).filter((n) => !(n in resume!.done));
      const r = await fn<{ links: { n: number; url: string }[] }>("upload_urls", { media: resume.media, parts: todo });
      mediaId = resume.media; parts = resume.parts; partBytes = Math.ceil(file.size / parts); pending = r.links;
      // the server's part size decides the split; read it back from the first start
      const ps = Number(localStorage.getItem(`${RESUME}:ps:${resume.media}`)); if (ps > 0) partBytes = ps;
    } catch { resume = null; setResume(key, null); }
  }
  if (!resume) {
    const r = await fn<{ media: MediaInfo; part_bytes: number; links: { n: number; url: string }[] }>("upload_start",
      { project, name: o.name ?? file.name ?? "Untitled", mime, bytes: file.size, source: o.source ?? "upload" }, o.signal);
    mediaId = r.media.id; parts = r.media.parts; partBytes = r.part_bytes; pending = r.links;
    resume = { media: mediaId, parts, done: {}, at: Date.now() };
    if (o.source !== "export") { setResume(key, resume); try { localStorage.setItem(`${RESUME}:ps:${mediaId}`, String(partBytes)); } catch { /* ignore */ } }
  }
  const sizeOf = (n: number) => Math.min(partBytes!, file.size - n * partBytes!);
  const sentDone = () => Object.keys(resume!.done).reduce((s, n) => s + sizeOf(Number(n)), 0);
  const live: Record<number, number> = {};
  const report = () => o.onProgress?.(sentDone() + Object.values(live).reduce((a, b) => a + b, 0), file.size);
  report();
  // two parts at a time
  const queue = [...pending!];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const n = job.n; let url = job.url;
      for (let attempt = 0; ; attempt++) {
        try {
          const etag = await put(url, file.slice(n * partBytes!, n * partBytes! + sizeOf(n), mime), mime, (b) => { live[n] = b; report(); }, o.signal);
          delete live[n]; resume!.done[n] = etag || "x"; resume!.at = Date.now();
          if (o.source !== "export") setResume(key, resume);
          report();
          break;
        } catch (e) {
          delete live[n];
          if ((e as Error).name === "AbortError" || attempt >= 3) throw e;
          await wait(1000 * 2 ** attempt);
          if ((e as StudioError).status === 403) { const fresh = await fn<{ links: { n: number; url: string }[] }>("upload_urls", { media: mediaId!, parts: [n] }); url = fresh.links[0]?.url ?? url; }
        }
      }
    }
  };
  await Promise.all([worker(), worker()]);
  // the small editing copy and the thumbnail (best effort)
  const extra: Record<string, boolean> = {};
  for (const [what, blob] of [["proxy", o.proxy], ["thumb", o.thumb]] as const) {
    if (!blob) continue;
    try {
      const r = await fn<{ url: string }>("upload_extra", { media: mediaId!, what, bytes: blob.size });
      await put(r.url, blob, blob.type, () => {}, o.signal);
      extra[what] = true;
    } catch { /* the original still works */ }
  }
  const etags = Object.entries(resume!.done).map(([n, etag]) => ({ n: Number(n), etag }));
  const done = await fn<{ media: MediaInfo }>("upload_done", { media: mediaId!, etags, meta: o.meta ?? {}, ...extra });
  setResume(key, null);
  try { localStorage.removeItem(`${RESUME}:ps:${mediaId!}`); } catch { /* ignore */ }
  return { ...done.media, peaks: o.meta?.peaks ?? null, has_audio: o.meta?.has_audio ?? null };
}
