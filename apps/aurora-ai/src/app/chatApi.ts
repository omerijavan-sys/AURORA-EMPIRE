import { supabase } from "@/integrations/supabase/client";
import { getSettings, prefsText, setWeatherNote } from "./settings";
import { getModel, modelInfo } from "./models";
import { blockedText, noteBlocked, type PlanId } from "./plans";
import { runPlugins } from "./plugins";
import { noteCreditHeaders, noteCredits, tokensOf } from "./credits";
import { aboutApps as needsApps } from "./connectors";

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

/** The person's plan doesn't include the model, or they are out of credits: show the plans (and top-ups). */
export class NeedPlan extends Error {
  reason: "model" | "limit" | "credits"; plan?: PlanId; needs?: PlanId; resetsAt?: string | null;
  constructor(message: string, o: { reason: "model" | "limit" | "credits"; plan?: PlanId; needs?: PlanId; resetsAt?: string | null }) { super(message); Object.assign(this, o); }
}
const rpcCall = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
type Charge = { ok: boolean; reason?: string; tx?: number; plan?: PlanId; needs?: PlanId; needs_name?: string; model_name?: string; until?: string | null; note?: string | null; available?: number; plan_left?: number; topup_credits?: number; period_credits?: number };
export const OUT_OF_CREDITS = "Out of credits, upgrade or top up";

/**
 * Aether-V1 (answered by Primegram's prime-ai-chat) and Aurora Image (drawn in the app) take their credits here, with the
 * person's own session, before Aurora is asked. Returns the charge to give back if no answer comes, or null when the
 * credits couldn't be counted (never block a question for that). Paid models are charged on the server instead.
 */
async function chargeMine(model: "aether" | "aurora-image", long = false): Promise<number | null> {
  const { data, error } = await rpcCall("ai_credit_charge_mine", { p_model: model, p_long: long });
  if (error || !data) return null;
  const c = data as Charge;
  if (c.ok) { noteCredits(c); return c.tx ?? null; }
  if (c.reason === "fast") throw new Error("You are going a bit fast. Give Aurora a few seconds.");
  if (c.reason === "blocked") { noteBlocked(c.until ?? null, c.note ?? null); throw new Error(blockedText(c.until, c.note)); }
  if (c.reason === "credits") { noteCredits({ ...c, available: c.available ?? 0 }); throw new NeedPlan(OUT_OF_CREDITS, { reason: "credits", plan: c.plan }); }
  if (c.reason === "model") throw new NeedPlan(`${c.model_name} comes with Aurora AI ${c.needs_name}. Upgrade to use it.`, { reason: "model", plan: c.plan, needs: c.needs });
  if (c.reason === "signin") throw new NeedSignIn("Sign in again to keep going.");
  return null;
}
/** Gives a charge back when the answer didn't come. */
export async function refundMine(tx: number | null): Promise<void> {
  if (tx === null) return;
  const { data } = await Promise.resolve(rpcCall("ai_credit_refund_mine", { p_tx: tx })).catch(() => ({ data: null }));
  if (data && (data as Charge).ok) noteCredits(data as Charge);
}
/** Takes Aurora Image's credits (30) before a picture is drawn. Returns the charge, to give back if the picture fails. */
export const chargeImage = () => chargeMine("aurora-image");

/**
 * Sends a chat to Aurora with the chosen model (extra.model, else the one picked in the chat).
 * Signed in on Aether-V1, and always in Voice mode: Primegram's own prime-ai-chat, exactly as Primegram X does, with the
 * person's settings as a system note. Signed in on another model: aurora-ai-chat with their session.
 * Not signed in: the free tier (aurora-ai-chat), text only, Aether-V1 only.
 * Returns the streaming response; throws NeedSignIn when Aurora says to sign in, and NeedPlan when the person's plan
 * doesn't include the model or its usage window is used up.
 */
export async function sendChat(messages: ApiMsg[], extra: Record<string, unknown> = {}, signal?: AbortSignal): Promise<Response> {
  // context: the project's instructions and files and the documents attached in this chat (3.8), sent as part of the
  // person's system note; web: look the question up on the web even when it doesn't sound like news (3.8)
  const { model: wanted, context: ctxIn, web: webIn, ...rest } = extra;
  const context = typeof ctxIn === "string" ? ctxIn.slice(0, CONTEXT_MAX) : "";
  const web = webIn === true;
  const pick = typeof wanted === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(wanted) ? wanted : getModel();
  const model: string = extra.mode === "voice" ? "aether" : pick;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const prefs = prefsText();
  if (token) {
    // one system note for the person's settings and their project and documents (the server keeps at most three)
    const note = [prefs ? `The person's own preferences for how you answer (follow them unless they conflict with safety):\n${prefs}` : "", context].filter(Boolean).join("\n\n");
    const sys = note ? [{ role: "system", content: note }] : [];
    // plugins look things up for the latest question (not for Aura Code, which sends its own instructions)
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const plug = extra.mode === "tool" || !lastUser ? { note: "", used: [] as string[] } : await runPlugins(textOfContent(lastUser.content));
    if (plug.note) sys.push({ role: "system", content: plug.note });
    const [first, ...others] = messages;
    // keep a leading system message (e.g. Magic mode) first
    const body = first?.role === "system" ? [first, ...sys, ...others] : [...sys, ...messages];
    const tag = (r: Response) => Object.assign(r, { auroraPlugins: plug.used });
    // a question about the person's apps (Gmail, Calendar, GitHub…) goes to aurora-ai-chat, which has their tools
    const aboutApps = extra.mode !== "voice" && extra.mode !== "tool" && !!lastUser && needsApps(textOfContent(lastUser.content));
    // documents, a project and a web lookup on request go to aurora-ai-chat, which reads them (Primegram's prime-ai-chat doesn't)
    if (model === "aether" && !aboutApps && !context && !web) {
      // Aether-V1 and Voice mode: 1 credit (2 for a long chat), taken first, given back if no answer comes
      const tx = await chargeMine("aether", tokensOf(body) > 8000);
      try {
        const r = await fetch(SIGNED_IN_URL, { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...rest, messages: body }) });
        if (!r.ok) void refundMine(tx);
        return tag(r);
      } catch (e) { void refundMine(tx); throw e; }
    }
    const r = await fetch(FREE_URL, { method: "POST", signal, headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...rest, model, ...(web ? { web: true } : {}), messages: body.slice(-30) }) });
    noteCreditHeaders(r.headers);
    if (!r.ok) {
      const j = await r.clone().json().catch(() => ({}));
      if (j.signin) throw new NeedSignIn(j.error || "Sign in again to keep going.");
      if (j.blocked) { noteBlocked(); throw new Error(j.error || blockedText()); }
      if (j.credits) { noteCredits({ available: Number(j.available ?? 0) }); throw new NeedPlan(j.error || OUT_OF_CREDITS, { reason: "credits", plan: j.plan }); }
      if (j.upgrade || j.limit) throw new NeedPlan(j.error || "Upgrade your plan to keep going.", { reason: j.limit ? "limit" : "model", plan: j.plan, needs: j.needs, resetsAt: j.resets_at });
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

/**
 * Aurora Workspace's agent (aurora-ai-chat, mode "agent"): always the server's tool loop, whichever model is chosen (Aurora
 * Auto too, which otherwise answers through prime-ai-chat). Answers with a stream of { agent: event } lines. Signed in only.
 */
export async function sendAgent(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new NeedSignIn("Sign in to use Aurora in the Workspace.");
  const prefs = prefsText();
  const r = await fetch(FREE_URL, { method: "POST", signal, headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...body, mode: "agent", ...(prefs ? { prefs } : {}) }) });
  noteCreditHeaders(r.headers);
  if (!r.ok) {
    const j = await r.clone().json().catch(() => ({}));
    if (j.signin) throw new NeedSignIn(j.error || "Sign in again to keep going.");
    if (j.blocked) { noteBlocked(); throw new Error(j.error || blockedText()); }
    if (j.credits) { noteCredits({ available: Number(j.available ?? 0) }); throw new NeedPlan(j.error || OUT_OF_CREDITS, { reason: "credits", plan: j.plan }); }
    if (j.upgrade || j.limit) throw new NeedPlan(j.error || "Upgrade your plan to keep going.", { reason: j.limit ? "limit" : "model", plan: j.plan, needs: j.needs, resetsAt: j.resets_at });
    throw new Error(j.error || `Aurora said ${r.status}`);
  }
  return r;
}

/** The most characters of project and document text sent with a question (the server takes up to 80,000 a note). */
export const CONTEXT_MAX = 72_000;

// ---------- saved chats (signed in) ----------
export type ChatSummary = { id: string; title: string; updated_at: string; pinned?: boolean; project?: string | null };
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
/** Keeps the first `keep` saved messages of a chat and removes the rest (before an edited question or a regenerated answer is saved). */
export async function trimChat(id: string, keep: number): Promise<boolean> {
  if (!getSettings().saveChats) return false;
  return !(await rpc("ai_my_chat_trim", { p_chat: id, p_keep: Math.max(0, keep) })).error;
}
/** Starts a new saved chat with the first `keep` messages of a chat. Returns its title, or null. */
export async function branchChat(id: string, newId: string, keep: number): Promise<string | null> {
  const { data, error } = await rpc("ai_my_chat_branch", { p_chat: id, p_new: newId, p_keep: keep });
  return error ? null : (data as string | null);
}
export async function pinChat(id: string, pin: boolean): Promise<void> {
  const { error } = await rpc("ai_my_chat_pin", { p_chat: id, p_pin: pin });
  if (error) throw new Error(/up to 10/.test(error.message) ? "You can pin up to 10 chats." : "Couldn't change that pin.");
}
/** Good (1) or Bad (-1) on an answer. */
export async function rateAnswer(o: { chat?: string; model?: string; rating: 1 | -1; question: string; answer: string; note?: string }): Promise<boolean> {
  const { data, error } = await rpc("ai_my_feedback", { p_chat: o.chat ?? null, p_model: o.model ?? "", p_rating: o.rating, p_question: o.question.slice(0, 1000), p_answer: o.answer.slice(0, 2000), p_note: o.note ?? "" });
  return !error && data === true;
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

// ---------- search inside saved chats (3.8) ----------
export type ChatHit = ChatSummary & { snippet: string | null };
/** Chats whose title or messages have every word, newest first (at most 30). */
export async function searchChats(q: string): Promise<ChatHit[]> {
  const { data, error } = await rpc("ai_my_chat_search", { p_q: q.slice(0, 100) });
  if (error) throw new Error(/function|schema cache/i.test(error.message) ? "unavailable" : "Couldn't search your chats.");
  return (data as ChatHit[] | null) ?? [];
}

// ---------- Projects (3.8): chats with shared instructions and knowledge files ----------
export type Project = { id: string; name: string; instructions: string; updated_at: string; chats: number; files: number };
export type ProjectFile = { id: string; name: string; content: string; chars: number; created_at: string };
const plain = (m: string) => m.replace(/^.*?ERROR:\s*/i, "").replace(/\s*\(SQLSTATE.*$/, "");
/** null when Projects aren't switched on yet (the database part isn't there). */
export async function listProjects(): Promise<Project[] | null> {
  const { data, error } = await rpc("ai_my_projects");
  if (error) { if (/function|schema cache/i.test(error.message)) return null; throw new Error("Couldn't load your projects."); }
  return (data as Project[] | null) ?? [];
}
export async function saveProject(id: string | null, name: string, instructions: string): Promise<string> {
  const { data, error } = await rpc("ai_my_project_save", { p_id: id, p_name: name, p_instructions: instructions });
  if (error) throw new Error(/up to 50/.test(error.message) ? plain(error.message) : "Couldn't save the project.");
  if (!data) throw new Error("Couldn't save the project.");
  return data as string;
}
export const deleteProject = async (id: string) => !(await rpc("ai_my_project_delete", { p_id: id })).error;
export async function projectFiles(id: string): Promise<ProjectFile[]> {
  const { data, error } = await rpc("ai_my_project_files", { p_project: id });
  if (error) throw new Error("Couldn't load the project's files.");
  return (data as ProjectFile[] | null) ?? [];
}
export async function addProjectFile(project: string, name: string, content: string): Promise<void> {
  const { data, error } = await rpc("ai_my_project_file_add", { p_project: project, p_name: name, p_content: content });
  if (error) throw new Error(/up to 20|too much text|is full/.test(error.message) ? plain(error.message) : `Couldn't add ${name}.`);
  if (!data) throw new Error(`Couldn't add ${name}.`);
}
export const deleteProjectFile = async (id: string) => !(await rpc("ai_my_project_file_delete", { p_file: id })).error;
export const setChatProject = async (chat: string, project: string | null) => (await rpc("ai_my_chat_set_project", { p_chat: chat, p_project: project })).data === true;
