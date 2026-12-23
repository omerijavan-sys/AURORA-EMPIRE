import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Aurora AI 4.0: plans paid in credits, the models each plan unlocks, and your own plan and credits.
 * The server keeps the numbers (ai_credit_plans_list, ai_models_list, ai_my_account) and charges before each answer;
 * the app only shows them and locks what your plan doesn't include.
 */
export type PlanId = "free" | "lite" | "pro" | "ultra" | "max";
export interface Plan { plan: PlanId; name: string; price_kes: number; monthly_credits: number; daily_credits: number; rank: number; features: string[]; popular: boolean }
export interface CatalogModel {
  id: string; name: string; provider: string; kind: "chat" | "image"; min_plan: PlanId; credits: number; tagline: string;
  /** "manual": Aurora AI's own picks; "sync": read from a provider with the server's key (aurora-ai-models) */
  source?: "manual" | "sync";
  /** its place in the model picker (1 first); models without one are under Settings, All models */
  featured?: number | null;
  /** who makes it, for its logo (anthropic, google, openai, meta, mistralai…) */
  maker?: string;
  /** its last test, within a day, got no answer */
  down?: boolean;
}
export interface MyCredits {
  plan: PlanId; name: string; price_kes: number; features: string[]; admin: boolean;
  subscription_status: "none" | "active" | "expired"; subscription_end_date: string | null; next_credit_reset: string | null;
  credits_balance: number; topup_credits: number; daily_credits: number; daily_credits_used: number;
  /** what this period gives (Free: the day's 50) and what is left of it */
  period_credits: number; plan_left: number;
  /** plan credits left plus top-up credits */
  available: number;
  blocked?: boolean; blocked_until?: string | null; blocked_note?: string | null;
}

/** Used until the server answers. Same numbers as the ai_credit_plans table. */
export const DEFAULT_PLANS: Plan[] = [
  { plan: "free", name: "Free", price_kes: 0, monthly_credits: 0, daily_credits: 50, rank: 0, features: [], popular: false },
  { plan: "lite", name: "Lite", price_kes: 299, monthly_credits: 3000, daily_credits: 0, rank: 1, features: [], popular: false },
  { plan: "pro", name: "Pro", price_kes: 799, monthly_credits: 10000, daily_credits: 0, rank: 2, features: ["connectors"], popular: true },
  { plan: "ultra", name: "Ultra", price_kes: 1999, monthly_credits: 30000, daily_credits: 0, rank: 3, features: ["connectors", "priority"], popular: false },
  { plan: "max", name: "Max", price_kes: 4999, monthly_credits: 80000, daily_credits: 0, rank: 4, features: ["connectors", "priority", "fastest", "early"], popular: false },
];
/** Aurora's own models, used until the server's list arrives. */
export const DEFAULT_MODELS: CatalogModel[] = [
  { id: "krypton", name: "Aurora Fast", provider: "aurora", kind: "chat", min_plan: "free", credits: 1, tagline: "Aurora's quick model", featured: 1, maker: "aurora" },
  { id: "aether", name: "Aurora Auto", provider: "aurora", kind: "chat", min_plan: "free", credits: 1, tagline: "Aurora's everyday model", featured: 9, maker: "aurora" },
  { id: "aurora-image", name: "Aurora Image", provider: "aurora", kind: "image", min_plan: "free", credits: 30, tagline: "Make a picture" },
  { id: "vortex", name: "Aurora Code", provider: "aurora", kind: "chat", min_plan: "lite", credits: 5, tagline: "Aurora's coding model", featured: 10, maker: "aurora" },
  { id: "maximus-free", name: "Maximus Code Free", provider: "aurora", kind: "chat", min_plan: "free", credits: 2, tagline: "Auto-switching coder, free models", featured: 11, maker: "aurora" },
  { id: "maximus-lite", name: "Maximus Code Lite", provider: "aurora", kind: "chat", min_plan: "lite", credits: 5, tagline: "Auto-switching coder that plans first", featured: 12, maker: "aurora" },
  { id: "maximus-pro", name: "Maximus Code Pro", provider: "aurora", kind: "chat", min_plan: "pro", credits: 15, tagline: "Auto-switching coder, strongest models", featured: 13, maker: "aurora" },
  { id: "obsidian", name: "Obsidian-1", provider: "aurora", kind: "chat", min_plan: "pro", credits: 5, tagline: "Deep reasoning" },
  { id: "apex", name: "Apex-1", provider: "aurora", kind: "chat", min_plan: "pro", credits: 5, tagline: "Aurora's most capable" },
];

type State = { plans: Plan[]; models: CatalogModel[]; mine: MyCredits | null };
let state: State = { plans: DEFAULT_PLANS, models: DEFAULT_MODELS, mine: null };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const getPlans = () => state;
export const usePlans = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getPlans);
export const getCredits = () => state.mine;
export const useCredits = () => usePlans().mine;
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
const call = (fn: string) => Promise.resolve(rpc(fn)).catch(() => ({ data: null, error: null }));

/**
 * Once a visit, asks the server to bring the model list up to date with the AI keys it has (it does so at most every
 * 12 hours); when it starts, the new list is fetched a little later.
 */
let pinged = false;
function pingModels() {
  if (pinged) return; pinged = true;
  void supabase.functions.invoke("aurora-ai-models", { body: { action: "ping" } }).then(({ data }) => {
    if ((data as { started?: boolean } | null)?.started) setTimeout(() => { void refreshModels(); }, 45000);
  }).catch(() => { /* the list we have is fine */ });
}
/** Just the model list again (after a refresh of the providers' lists). */
export async function refreshModels(): Promise<void> {
  const models = await call("ai_models_list");
  if (Array.isArray(models.data) && models.data.length) set({ models: models.data as CatalogModel[] });
}

/** Loads the plans, the models and, when signed in, your own plan and credits. */
export async function refreshCredits(signedIn: boolean): Promise<void> {
  pingModels();
  const [plans, models, mine] = await Promise.all([call("ai_credit_plans_list"), call("ai_models_list"), signedIn ? call("ai_my_account") : Promise.resolve({ data: null })]);
  set({
    plans: Array.isArray(plans.data) && plans.data.length ? (plans.data as Plan[]) : state.plans,
    models: Array.isArray(models.data) && models.data.length ? (models.data as CatalogModel[]) : state.models,
    mine: (mine.data as MyCredits | null) ?? null,
  });
}
export const clearCredits = () => set({ mine: null });

/** The numbers the server sent back with a charge or an answer. */
export function noteCredits(u: Partial<MyCredits>) {
  const mine = state.mine;
  if (!mine) return;
  const n = (v: unknown, d: number) => Number.isFinite(Number(v)) && v !== null && v !== undefined && v !== "" ? Number(v) : d;
  set({ mine: { ...mine, available: n(u.available, mine.available), plan_left: n(u.plan_left, mine.plan_left),
    topup_credits: n(u.topup_credits, mine.topup_credits), period_credits: n(u.period_credits, mine.period_credits) } });
}
/** From the X-Credits-* headers of an answer from aurora-ai-chat. */
export function noteCreditHeaders(h: Headers) {
  if (h.get("X-Credits-Left") === null) return;
  noteCredits({ available: Number(h.get("X-Credits-Left")), plan_left: Number(h.get("X-Credits-Plan-Left")),
    topup_credits: Number(h.get("X-Credits-Topup")), period_credits: Number(h.get("X-Credits-Period")) });
}
/** An admin has paused this person's access. */
export function noteBlocked(until?: string | null, note?: string | null) {
  const mine = state.mine;
  if (!mine) return;
  set({ mine: { ...mine, blocked: true, blocked_until: until ?? mine.blocked_until ?? null, blocked_note: note ?? mine.blocked_note ?? null } });
}

// ---------- what a plan unlocks ----------
const rankOf = (plan: string | undefined, s: State = state) => s.plans.find((p) => p.plan === plan)?.rank ?? 0;
export const planName = (plan: string | undefined, s: State = state) => s.plans.find((p) => p.plan === plan)?.name ?? "Free";
/** The plan you're on now (signed out: Free). Admins use everything. */
export const myRank = (s: State = state) => (s.mine?.admin ? 99 : rankOf(s.mine?.plan ?? "free", s));
/** Whether you can use a model now. Without an account: Aurora Auto only. */
export function canUse(id: string, s: State = state, guest = !s.mine): boolean {
  const m = s.models.find((x) => x.id === id);
  if (!m) return false;
  if (guest) return id === "aether";
  return rankOf(m.min_plan, s) <= myRank(s);
}
/** The models each plan adds, for the pricing page. */
export const modelsFor = (plan: PlanId, s: State = state) => s.models.filter((m) => m.min_plan === plan);
/** Aurora AI's own picks (not every model read from the providers), for short lists. */
export const isFeatured = (m: { source?: string }) => m.source !== "sync";
export const hasFeature = (f: string, s: State = state) => !!s.mine?.admin || !!s.mine?.features?.includes(f);

/** Rough token count of a chat (about 4 characters a token; a photo counts as 1,500), as the server counts it. */
export function tokensOf(messages: { role: string; content: unknown }[]): number {
  let chars = 0, photos = 0;
  for (const m of messages) {
    if (typeof m.content === "string") chars += m.content.length;
    else if (Array.isArray(m.content)) for (const p of m.content as { type?: string; text?: string }[]) { if (p?.type === "text") chars += (p.text ?? "").length; else photos++; }
  }
  return Math.ceil(chars / 4) + photos * 1500;
}
