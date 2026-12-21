import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { ModelId } from "./models";

/**
 * Aurora AI plans: Free, Premium (KSh 500), Pro (KSh 2,000) and Ultra (KSh 5,000) a month, paid by M-Pesa or card
 * through Primegram X's Paystack account. The prices, models and limits come from the server (ai_plans).
 */
export type PlanId = "free" | "premium" | "pro" | "ultra";
export interface Plan { plan: PlanId; name: string; price_kes: number; models: ModelId[]; window_hours: number; window_units: number }
export interface MyPlan {
  plan: PlanId; name: string; price_kes: number; models: ModelId[]; until: string | null; admin: boolean;
  window_hours: number; limit: number; used: number; left: number; resets_at: string | null;
  /** An admin has paused this person's Aurora AI access (until null = until they unblock it). */
  blocked?: boolean; blocked_until?: string | null; blocked_note?: string | null;
}

/** Used until the server answers (and for people without an account). Same numbers as the ai_plans table. */
export const DEFAULT_PLANS: Plan[] = [
  { plan: "free", name: "Free", price_kes: 0, models: ["aether"], window_hours: 3, window_units: 10 },
  { plan: "premium", name: "Premium", price_kes: 500, models: ["aether", "krypton", "vortex"], window_hours: 3, window_units: 60 },
  { plan: "pro", name: "Pro", price_kes: 2000, models: ["aether", "krypton", "vortex", "obsidian", "apex"], window_hours: 3, window_units: 300 },
  { plan: "ultra", name: "Ultra", price_kes: 5000, models: ["aether", "krypton", "vortex", "obsidian", "apex"], window_hours: 168, window_units: 84000 },
];
export const PLAN_BLURB: Record<PlanId, string> = {
  free: "Try Aurora with her everyday model.",
  premium: "More use, and the fast logic and coding models.",
  pro: "Every model, including Obsidian-1 and Apex-1, with 5× Premium’s use.",
  ultra: "Every model with 5× Pro’s use, and no 3-hour limit: just a weekly one.",
};

type State = { plans: Plan[]; mine: MyPlan | null };
let state: State = { plans: DEFAULT_PLANS, mine: null };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const getPlans = () => state;
export const usePlans = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getPlans);
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

/** Loads the plans and, when signed in, your own plan and usage. */
export async function refreshPlans(signedIn: boolean): Promise<void> {
  const [list, mine] = await Promise.all([
    Promise.resolve(rpc("ai_plans_list")).catch(() => ({ data: null, error: null })),
    signedIn ? Promise.resolve(rpc("ai_my_plan")).catch(() => ({ data: null, error: null })) : Promise.resolve({ data: null, error: null }),
  ]);
  set({ plans: Array.isArray(list.data) && list.data.length ? (list.data as Plan[]) : state.plans, mine: (mine.data as MyPlan | null) ?? null });
}
export const clearMyPlan = () => set({ mine: null });

/** The models you can use now. Without an account: the free plan's. */
export const allowedModels = (s: State = state): ModelId[] => s.mine?.models ?? s.plans.find((p) => p.plan === "free")?.models ?? ["aether"];

/** Usage after a question, as the server reported it. */
export function noteUsage(u: { plan?: string; left?: number; limit?: number; resets_at?: string | null }) {
  if (!state.mine) return;
  const left = Number(u.left), limit = Number.isFinite(Number(u.limit)) && u.limit !== undefined ? Number(u.limit) : state.mine.limit;
  if (!Number.isFinite(left) || !Number.isFinite(limit)) return;
  set({ mine: { ...state.mine, left, limit, used: limit - left, resets_at: u.resets_at || state.mine.resets_at } });
}

/** An admin has paused this person's access: shown in the chat, on the home screen and in Settings. */
export function blockedText(until?: string | null, note?: string | null): string {
  const u = until ?? state.mine?.blocked_until, n = note ?? state.mine?.blocked_note;
  return `An admin has paused your Aurora AI access${u ? ` until ${whenText(u)}` : ""}.${n ? ` Reason: ${n}` : ""} Contact support@primegramx.co.ke if you think this is a mistake.`;
}
export function noteBlocked(until?: string | null, note?: string | null) {
  if (!state.mine) return;
  set({ mine: { ...state.mine, blocked: true, blocked_until: until ?? state.mine.blocked_until ?? null, blocked_note: note ?? state.mine.blocked_note ?? null } });
}

/** "3 hours", "week" */
export const windowName = (hours: number) => hours >= 168 ? "week" : `${hours} hours`;
export const ksh = (n: number) => `KSh ${n.toLocaleString("en-KE")}`;
export function whenText(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  return `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

// ---------- paying ----------
const PENDING = "aurora_ai_pending_payment";
type Billing = { authorization_url?: string; reference?: string; status?: string; kind?: string; plan?: string; credits?: number; until?: string; error?: string; results?: { status: string; kind?: string; plan?: string; credits?: number }[] };
async function billing(body: Record<string, unknown>): Promise<Billing> {
  const { data, error } = await supabase.functions.invoke("aurora-ai-billing", { body });
  if (error) {
    let msg = (data as Billing | null)?.error;
    if (!msg) { try { msg = (await (error as { context?: Response }).context?.json())?.error; } catch { /* ignore */ } }
    throw new Error(msg || "Couldn't reach payments. Check your connection and try again.");
  }
  return data as Billing;
}

/** Aurora AI 4.0's paid plans: Lite, Pro, Ultra and Max. */
export type CreditPlanId = "lite" | "pro" | "ultra" | "max";
async function checkout(body: Record<string, unknown>): Promise<void> {
  const back = `${location.origin}${import.meta.env.BASE_URL || "/ai/"}`;
  const d = await billing({ action: "checkout", ...body, return_url: back.startsWith("https://") ? back : undefined });
  if (!d.authorization_url || !d.reference) throw new Error(d.error || "Couldn't start the payment");
  try { localStorage.setItem(PENDING, d.reference); } catch { /* ignore */ }
  location.assign(d.authorization_url);
}
/** Starts paying for a plan: goes to Paystack's checkout (M-Pesa or card), which brings you back to Aurora AI. */
export const startCheckout = (plan: CreditPlanId, method: "mpesa" | "card") => checkout({ kind: "plan", plan, method });
/** Starts a credit top-up: KSh 100 gives 1,000 credits, which never expire. */
export const startTopup = (kes: number, method: "mpesa" | "card") => checkout({ kind: "topup", kes, method });

/** After checkout (or when the app opens): asks the server to confirm payments with Paystack. Returns the new plan, if any. */
export async function confirmPayments(reference?: string | null): Promise<{ kind?: string; plan?: string; credits?: number; failed?: boolean } | null> {
  let saved: string | null = null;
  try { saved = localStorage.getItem(PENDING); } catch { /* ignore */ }
  const ref = reference && /^aai_[0-9a-f]{32}$/.test(reference) ? reference : saved;
  if (!ref) return null;
  const d = await billing({ action: "verify", reference: ref });
  if (d.status === "success" || d.status === "failed" || d.status === "unknown") { try { localStorage.removeItem(PENDING); } catch { /* ignore */ } }
  if (d.status === "success") return { kind: d.kind, plan: d.plan, credits: d.credits };
  if (d.status === "failed") return { failed: true };
  // still waiting: also check anything else that was started
  const s = await billing({ action: "sync" }).catch(() => null);
  const ok = s?.results?.find((r) => r.status === "success");
  return ok ? { kind: ok.kind, plan: ok.plan, credits: ok.credits } : null;
}
