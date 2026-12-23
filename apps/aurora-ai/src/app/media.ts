import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { NeedPlan, NeedSignIn, OUT_OF_CREDITS } from "./chatApi";
import { noteCredits, getPlans, myRank, type MyCredits, type PlanId } from "./credits";

/**
 * Create image, Create video and Create music: Java Prime's lists of outside models (ai_media_models), made on the
 * server by aurora-ai-create (OpenRouter for video and pictures, Gemini's Lyria for music, Ideogram's own API).
 * Each creation costs the model's credits, shown before it is made; a failed one gives them back.
 */
const URL_ = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/aurora-ai-create`;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export type MediaKind = "image" | "video" | "music";
export interface MediaModel {
  id: string; kind: MediaKind; name: string; maker: string; min_plan: PlanId; credits: number; sort: number; tagline: string;
  /** its provider's key is set on the server */
  ready: boolean; seconds: number | null; resolution: string | null; sound: boolean | null;
}
export interface MediaJob {
  id: string; model: string; kind: MediaKind; prompt: string; status: "running" | "done" | "failed";
  url: string | null; mime: string | null; lyrics: string | null; credits: number; error: string | null; created_at: string;
}

/** Logo of each model's maker (the company's own mark), in public/logos. */
export const makerLogo = (maker: string) => `${import.meta.env.BASE_URL}logos/${maker}.${maker === "aurora" ? "png" : "svg"}`;
export const MAKER: Record<string, string> = {
  google: "Google", xai: "xAI", bytedance: "ByteDance", alibaba: "Alibaba", minimax: "MiniMax", meta: "Meta", runway: "Runway",
  bfl: "Black Forest Labs", openai: "OpenAI", ideogram: "Ideogram", aurora: "Aurora",
};
export const PLAN_TAG: Record<string, string> = { free: "FREE", lite: "LITE", pro: "PRO", ultra: "ULTRA", max: "MAX" };
export const KIND_LABEL: Record<MediaKind, string> = { image: "Create image", video: "Create video", music: "Create music" };

async function call<T>(body: Record<string, unknown>, signedIn = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: KEY };
  if (signedIn) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new NeedSignIn("Sign in with your Primegram X account to create.");
    headers.Authorization = `Bearer ${token}`;
  } else headers.Authorization = `Bearer ${KEY}`;
  let r: Response;
  try { r = await fetch(URL_, { method: "POST", headers, body: JSON.stringify(body) }); }
  catch { throw new Error("You seem to be offline. Check your connection and try again."); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.signin) throw new NeedSignIn(j.error || "Sign in again to keep going.");
    if (j.credits) { noteCredits({ available: j.available ?? 0 }); throw new NeedPlan(OUT_OF_CREDITS, { reason: "credits", plan: j.plan }); }
    if (j.upgrade) throw new NeedPlan(j.error, { reason: "model", plan: j.plan, needs: j.needs });
    throw new Error(j.error || "Something went wrong. Please try again.");
  }
  return j as T;
}

// ---------- the models, loaded once a visit ----------
let models: MediaModel[] = [];
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function loadMediaModels(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = call<{ models: MediaModel[] }>({ action: "models" }, false)
    .then((r) => { models = (r.models ?? []).filter((m) => m.ready); emit(); })
    .catch(() => { loading = null; });
  return loading;
}
export function useMediaModels(kind: MediaKind): MediaModel[] {
  const all = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => models);
  useEffect(() => { void loadMediaModels(); }, []);
  return all.filter((m) => m.kind === kind);
}

const rankOf = (plan: string) => getPlans().plans.find((p) => p.plan === plan)?.rank ?? 0;
/** The person's plan includes this model (the server checks again). */
export const canMake = (m: MediaModel, guest: boolean) => !guest && rankOf(m.min_plan) <= myRank();

// ---------- the model chosen for each kind, kept on this device ----------
const PICK_KEY = "aurora_ai_media_pick";
let picks: Partial<Record<MediaKind, string>> = (() => { try { return JSON.parse(localStorage.getItem(PICK_KEY) || "{}"); } catch { return {}; } })();
const pickSubs = new Set<() => void>();
export function setMediaPick(kind: MediaKind, id: string) {
  picks = { ...picks, [kind]: id };
  try { localStorage.setItem(PICK_KEY, JSON.stringify(picks)); } catch { /* ignore */ }
  pickSubs.forEach((f) => f());
}
/** The chosen model for a kind, else the first one the person's plan includes, else the first. */
export function useMediaPick(kind: MediaKind, guest: boolean): MediaModel | null {
  const list = useMediaModels(kind);
  const p = useSyncExternalStore((f) => { pickSubs.add(f); return () => { pickSubs.delete(f); }; }, () => picks);
  return list.find((m) => m.id === p[kind] && canMake(m, guest)) ?? list.find((m) => canMake(m, guest)) ?? list[0] ?? null;
}

// ---------- making ----------
export async function createMedia(model: string, prompt: string): Promise<MediaJob> {
  const r = await call<{ job: MediaJob; account?: Partial<MyCredits> }>({ action: "create", model, prompt });
  if (r.account) noteCredits(r.account);
  return r.job;
}
export const mediaStatus = (id: string) => call<{ job: MediaJob }>({ action: "status", id }).then((r) => r.job);
export const myCreations = () => call<{ jobs: MediaJob[] }>({ action: "list" }).then((r) => r.jobs);
export const findMediaModel = (id: string) => models.find((m) => m.id === id) ?? null;
/** What one creation of this model makes, for the picker: "6 s video with sound, 720p". */
export function madeText(m: MediaModel): string {
  if (m.kind === "video") return `${m.seconds ?? 5} s video${m.sound ? " with sound" : ""}${m.resolution ? `, ${m.resolution}` : ""}`;
  if (m.kind === "music") return m.tagline;
  return "1 picture";
}
