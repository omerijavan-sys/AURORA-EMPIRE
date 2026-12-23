/**
 * Talks to the astria-studio edge function. The server checks Pro on every call; a Free or Lite account gets an
 * UpgradeNeeded error, and the app shows the locked studio.
 */
import { supabase } from "@/integrations/supabase/client";
import { noteCredits, type MyCredits } from "@/app/credits";
import type { Doc, Meta, Project, ProjectSummary } from "./types";

const URL_ = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/astria-studio`;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export class UpgradeNeeded extends Error {}
export class SignInNeeded extends Error {}
export class OutOfCredits extends Error {}
export class Conflict extends Error { constructor(msg: string, public version: number) { super(msg); } }
export class ApiError extends Error { constructor(msg: string, public status: number) { super(msg); } }

async function call<T>(body: Record<string, unknown>, timeoutMs = 45000): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new SignInNeeded("Sign in with your Primegram X account to use Astria Studio.");
  const ac = new AbortController();
  const t = window.setTimeout(() => ac.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(URL_, { method: "POST", signal: ac.signal, headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(ac.signal.aborted ? "The studio server took too long to answer. Please try again." : "You seem to be offline. Check your connection and try again.", 0);
  } finally { window.clearTimeout(t); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.signin) throw new SignInNeeded(j.error || "Sign in again to keep going.");
    if (j.upgrade) throw new UpgradeNeeded(j.error || "Astria Studio comes with Aurora AI Pro.");
    if (j.credits) { noteCredits({ available: j.available ?? 0 }); throw new OutOfCredits(j.error || "Out of credits. Upgrade or top up."); }
    if (j.conflict) throw new Conflict(j.error, j.version);
    throw new ApiError(j.error || "Something went wrong. Please try again.", r.status);
  }
  return j as T;
}

export type Urls = Record<string, string>;
export const access = () => call<{ ok: true; plan: string; admin: boolean }>({ action: "access" });
export const listProjects = () => call<{ projects: ProjectSummary[] }>({ action: "list" }).then((r) => r.projects);
export const getProject = (id: string) => call<{ project: Project; urls: Urls }>({ action: "get", id }).then((r) => ({ ...r.project, bpm: Number(r.project.bpm), urls: r.urls }));
export const createProject = (p: Meta & { doc: Doc; lyrics: string }) => call<{ project: Project }>({ action: "create", project: p }).then((r) => r.project);
export const saveProject = (id: string, version: number | null, p: Meta & { doc: Doc; lyrics: string }) =>
  call<{ version: number; updated_at: string }>({ action: "save", id, version, project: p });
export const renameProject = (id: string, name: string) => call<{ project: ProjectSummary }>({ action: "rename", id, name }).then((r) => r.project);
export const duplicateProject = (id: string, name: string) => call<{ project: ProjectSummary; missing: number }>({ action: "duplicate", id, name });
export const deleteProject = (id: string) => call<{ ok: true }>({ action: "delete", id });
export const signAudio = (projectId: string, rec: string[], gen: string[]) => call<{ urls: Urls }>({ action: "sign", project_id: projectId, rec, gen }).then((r) => r.urls);

/** Saves a recording into the project's private folder; gives its path. */
export async function uploadRecording(projectId: string, blob: Blob): Promise<string> {
  const u = await call<{ bucket: string; path: string; token: string; mime: string }>({ action: "upload", project_id: projectId, mime: blob.type });
  const { error } = await supabase.storage.from(u.bucket).uploadToSignedUrl(u.path, u.token, blob, { contentType: u.mime });
  if (error) throw new ApiError("The recording couldn't be saved. Check your connection and try again.", 0);
  return u.path;
}

export interface StudioModel { id: string; name: string; maker: string; credits: number; min_plan: string; tagline: string; sort: number; fixed_seconds: number | null; available: boolean; note: string | null }
export interface GenJob {
  id: string; model: string; prompt: string; status: "running" | "done" | "failed"; url: string | null; mime: string | null;
  lyrics: string | null; credits: number; error: string | null; created_at: string; track_id: string | null; target: "song" | "track"; placed: boolean;
}
export interface GenRequest { project_id: string; model: string; prompt: string; style: string; mood: string; seconds: number; target: "song" | "track"; track_id: string | null; track_type: string | null; use_lyrics: boolean; instrumental: boolean }

export const studioModels = () => call<{ models: StudioModel[] }>({ action: "models" }).then((r) => r.models);
export async function generate(g: GenRequest): Promise<GenJob> {
  const r = await call<{ job: GenJob; account: Partial<MyCredits> | null }>({ action: "generate", ...g }, 90000);
  if (r.account) noteCredits(r.account);
  return r.job;
}
export const jobStatus = (id: string) => call<{ job: GenJob }>({ action: "status", id }).then((r) => r.job);
export const projectJobs = (projectId: string) => call<{ jobs: GenJob[] }>({ action: "jobs", project_id: projectId }).then((r) => r.jobs);
export const markPlaced = (id: string) => call<{ ok: true }>({ action: "placed", id });
