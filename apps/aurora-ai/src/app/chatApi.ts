import { supabase } from "@/integrations/supabase/client";
import { getSettings, prefsText, setWeatherNote } from "./settings";
import { getModel, modelInfo, type ModelId } from "./models";
import { blockedText, noteBlocked, noteUsage, type PlanId } from "./plans";
import { runPlugins } from "./plugins";

const BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SIGNED_IN_URL = `${BASE}/functions/v1/prime-ai-chat`;
const FREE_URL = `${BASE}/functions/v1/aurora-ai-chat`;

type ApiMsg = { role: string; content: unknown };
const textOfContent = (c: unknown): string => typeof c === "string" ? c
  : Array.isArray(c) ? c.map((p: { type?: string; text?: string }) => p?.type === "text" ? p.text ?? "" : "").join(" ") : "";

/** A random id for this device, so the free tier can count questions without knowing who anyone is. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem("aurora_ai_device");
    if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 32);
      localStorage.setItem("aurora_ai_device", id);
    }
    return id;
  } catch { return "private-browsing-device"; }
}

/** Free questions left in this 3-hour window, as the server last said (null until the first free question). */
const FREE_WINDOW = 3 * 3600000;
let freeLeft: number | null = (() => { try { const v = JSON.parse(localStorage.getItem("aurora_ai_free") || "null"); return v && typeof v.at === "number" && Date.now() - v.at < FREE_WINDOW ? v.left : null; } catch { return null; } })();
const freeSubs = new Set<(n: number | null) => void>();
export const getFreeLeft = () => freeLeft;
export const onFreeLeft = (f: (n: number | null) => void) => { freeSubs.add(f); return () => { freeSubs.delete(f); }; };
const setFreeLeft = (n: number) => {
  freeLeft = n;
  try { localStorage.setItem("aurora_ai_free", JSON.stringify({ at: Date.now(), left: n })); } catch { /* ignore */ }
  freeSubs.forEach((f) => f(n));
};

export class NeedSignIn extends Error { limit: boolean; constructor(message: string, limit = false) { super(message); this.limit = limit; } }

/** The person's plan doesn't include the model, or its usage window is used up: show the plans. */
export class NeedPlan extends Error {
  reason: "model" | "limit"; plan?: PlanId; needs?: PlanId; resetsAt?: string | null;
  constructor(message: string, o: { reason: "model" | "limit"; plan?: PlanId; needs?: PlanId; resetsAt?: string | null }) { super(message); Object.assign(this, o); }
}
const rpcCall = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
type Turn = { ok: boolean; reason?: string; plan?: PlanId; needs?: PlanId; left?: number; limit?: number; window_hours?: number; resets_at?: string | null; until?: string | null; note?: string | null };
const PLAN_NAMES: Record<string, string> = { free: "Free", premium: "Premium", pro: "Pro", ultra: "Ultra" };
const resetText = (iso?: string | null) => iso ? new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "soon";
/** Aether-V1 answers through Primegram's prime-ai-chat, so its questions are counted against the plan here first. */
async function countAether(): Promise<void> {
  const { data, error } = await rpcCall("ai_plan_turn", { p_model: "aether" });
  if (error || !data) return; // never block a question because counting failed
  const t = data as Turn;
  if (t.ok) { noteUsage(t); return; }
  if (t.reason === "fast") throw new Error("You are going a bit fast. Give Aurora a few seconds.");
  if (t.reason === "blocked") { noteBlocked(t.until ?? null, t.note ?? null); throw new Error(blockedText(t.until, t.note)); }
  if (t.reason === "limit") {
    noteUsage({ ...t, left: 0 });
    throw new NeedPlan(`You've reached your ${PLAN_NAMES[t.plan ?? "free"]} plan's limit. It frees up again from ${resetText(t.resets_at)}${t.plan === "ultra" ? "" : ", or upgrade for more"}.`, { reason: "limit", plan: t.plan, resetsAt: t.resets_at });
  }
}

/**
 * Sends a chat to Aurora with the chosen model (extra.model, else the one picked in the chat).
 * Signed in on Aether-V1, and always in Voice mode: Primegram's own prime-ai-chat, exactly as Primegram X does, with the
 * person's settings as a system note. Signed in on another model: aurora-ai-chat with their session.
 * Not signed in: the free tier (aurora-ai-chat), text only, Aether-V1 only.
 * Returns the streaming response; throws NeedSignIn when Aurora says to sign in, and NeedPlan when the person's plan
 * doesn't include the model or its usage window is used up.
 */
export async function sendChat(messages: ApiMsg[], extra: Record<string, unknown> = {}, signal?: AbortSignal): Promise<Response> {
  const { model: wanted, ...rest } = extra;
  const model: ModelId = extra.mode === "voice" ? "aether" : modelInfo((wanted as string) ?? getModel()).id;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const prefs = prefsText();
  if (token) {
    const sys = prefs ? [{ role: "system", content: `The person's own preferences for how you answer (follow them unless they conflict with safety):\n${prefs}` }] : [];
    // plugins look things up for the latest question (not for Aura Code, which sends its own instructions)
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const plug = extra.mode === "tool" || !lastUser ? { note: "", used: [] as string[] } : await runPlugins(textOfContent(lastUser.content));
    if (plug.note) sys.push({ role: "system", content: plug.note });
    const [first, ...others] = messages;
    // keep a leading system message (e.g. Magic mode) first
    const body = first?.role === "system" ? [first, ...sys, ...others] : [...sys, ...messages];
    if (model === "aether") await countAether();
    const tag = (r: Response) => Object.assign(r, { auroraPlugins: plug.used });
    if (model === "aether") return tag(await fetch(SIGNED_IN_URL, { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...rest, messages: body }) }));
    const r = await fetch(FREE_URL, { method: "POST", signal, headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...rest, model, messages: body.slice(-30) }) });
    const left = r.headers.get("X-Usage-Left");
    if (left !== null) noteUsage({ left: Number(left), limit: Number(r.headers.get("X-Usage-Limit")), resets_at: r.headers.get("X-Usage-Reset") || null });
    if (!r.ok) {
      const j = await r.clone().json().catch(() => ({}));
      if (j.signin) throw new NeedSignIn(j.error || "Sign in again to keep going.");
      if (j.blocked) { noteBlocked(); throw new Error(j.error || blockedText()); }
      if (j.upgrade || j.limit) {
        if (j.limit) noteUsage({ left: 0, limit: Number.NaN });
        throw new NeedPlan(j.error || "Upgrade your plan to keep going.", { reason: j.limit ? "limit" : "model", plan: j.plan, needs: j.needs, resetsAt: j.resets_at });
      }
    }
    return tag(r);
  }
  if (modelInfo(model).plan !== "free") throw new NeedSignIn(`Sign in and choose a plan to use ${modelInfo(model).name}. Without an account, Aurora answers with Aether-V1.`);
  // free tier: plain text, short history, no system messages (Magic mode travels as a preference)
  const magic = messages.find((m) => m.role === "system");
  const plain = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : (m.content as { type: string; text?: string }[]).filter((p) => p.type === "text").map((p) => p.text).join(" ") }));
  const r = await fetch(FREE_URL, {
    method: "POST", signal, headers: { "Content-Type": "application/json", apikey: KEY },
    body: JSON.stringify({ free: true, device: deviceId(), model, prefs: [magic ? String(magic.content).slice(0, 600) : "", prefs].filter(Boolean).join("\n"), messages: plain.slice(-11) }),
  });
  const left = r.headers.get("X-Free-Left");
  if (left !== null) setFreeLeft(Number(left));
  if (!r.ok) {
    const j = await r.clone().json().catch(() => ({}));
    if (j.limit) setFreeLeft(0);
    if (j.signin) throw new NeedSignIn(j.error || "Sign in to keep going.", !!j.limit);
  }
  return r;
}

// ---------- saved chats (signed in) ----------
export type ChatSummary = { id: string; title: string; updated_at: string };
export type SavedMsg = { role: "user" | "assistant"; content: string; photo?: boolean };
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export async function listChats(): Promise<ChatSummary[]> {
  const { data, error } = await rpc("ai_my_chats");
  if (error) throw new Error("Couldn't load your chats.");
  return (data as ChatSummary[] | null) ?? [];
}
export async function loadChat(id: string): Promise<SavedMsg[]> {
  const { data, error } = await rpc("ai_my_chat_load", { p_chat: id });
  if (error) throw new Error("Couldn't open that chat.");
  return (data as SavedMsg[] | null) ?? [];
}
/** Saves one question and answer when saving is on. Returns the chat title, or null when not saved. */
export async function saveTurn(id: string, user: string, assistant: string, photo: boolean): Promise<string | null> {
  if (!getSettings().saveChats) return null;
  const { data, error } = await rpc("ai_my_chat_save", { p_chat: id, p_user: user || "(attachment)", p_assistant: assistant, p_photo: photo });
  return error ? null : (data as string | null);
}
export const renameChat = async (id: string, title: string) => !(await rpc("ai_my_chat_rename", { p_chat: id, p_title: title })).error;
export const deleteChat = async (id: string) => !(await rpc("ai_my_chat_delete", { p_chat: id })).error;
export const clearChats = async () => !(await rpc("ai_my_history_clear")).error;
export async function exportChats(): Promise<unknown> {
  const { data, error } = await rpc("ai_my_export");
  if (error) throw new Error("Couldn't export your chats.");
  return data;
}

// ---------- connector: location and weather ----------
const WMO: Record<number, string> = { 0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "cloudy", 45: "foggy", 48: "foggy", 51: "drizzly", 53: "drizzly", 55: "drizzly", 61: "rainy", 63: "rainy", 65: "heavy rain", 80: "showery", 81: "showery", 82: "stormy showers", 95: "thundery" };
export async function refreshWeather(ask = false): Promise<boolean> {
  try {
    if (!navigator.geolocation) return false;
    if (!ask && navigator.permissions) { const p = await navigator.permissions.query({ name: "geolocation" as PermissionName }); if (p.state !== "granted") return false; }
    const pos = await new Promise<GeolocationPosition>((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 8000, maximumAge: 1800000 }));
    const lat = pos.coords.latitude.toFixed(2), lon = pos.coords.longitude.toFixed(2);
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=precipitation_probability_max&timezone=auto&forecast_days=1`);
    const j = await r.json();
    setWeatherNote(`My approximate location: latitude ${lat}, longitude ${lon} (timezone ${j.timezone}). Weather here now: ${Math.round(j.current.temperature_2m)}°C and ${WMO[j.current.weather_code] ?? "fine"}, ${j.daily?.precipitation_probability_max?.[0] ?? 0}% chance of rain today. Use this only when it helps.`);
    return true;
  } catch { return false; }
}
