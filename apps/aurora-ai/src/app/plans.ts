import { supabase } from "@/integrations/supabase/client";
import { getPlans, noteBlocked as noteBlockedState, refreshCredits, clearCredits } from "./credits";

/**
 * Aurora AI plans (4.0): Free (50 credits a day), Lite (KSh 299, 3,000 credits a month), Pro (KSh 799, 10,000),
 * Ultra (KSh 1,999, 30,000) and Max (KSh 4,999, 80,000), and credit top-ups (KSh 100 = 1,000 credits), paid by M-Pesa
 * or card through Primegram X's Paystack account. Prices, credits and models come from the server; see credits.ts.
 */
export { usePlans, getPlans, canUse, modelsFor, isFeatured, planName, hasFeature, myRank, refreshModels, DEFAULT_PLANS } from "./credits";
export type { PlanId, Plan, MyCredits as MyPlan, CatalogModel } from "./credits";
/** Loads the plans, models and your credits. */
export const refreshPlans = (signedIn: boolean) => refreshCredits(signedIn);
export const clearMyPlan = () => clearCredits();

export const PLAN_BLURB: Record<string, string> = {
  free: "Try Aurora every day with the free models.",
  lite: "More credits, and Claude Sonnet, GPT-4o mini, Gemini Pro and Grok mini.",
  pro: "Opus, GPT-5, DeepSeek R1, Aura Code and connectors.",
  ultra: "Fable, studio pictures and priority answers.",
  max: "Everything, the fastest answers and new features first.",
};

/** An admin has paused this person's access: shown in the chat, on the home screen and in Settings. */
export function blockedText(until?: string | null, note?: string | null): string {
  const mine = getPlans().mine;
  const u = until ?? mine?.blocked_until, n = note ?? mine?.blocked_note;
  return `An admin has paused your Aurora AI access${u ? ` until ${whenText(u)}` : ""}.${n ? ` Reason: ${n}` : ""} Contact support@primegramx.co.ke if you think this is a mistake.`;
}
export const noteBlocked = (until?: string | null, note?: string | null) => noteBlockedState(until, note);

export const ksh = (n: number) => `KSh ${n.toLocaleString("en-KE")}`;
export const credits = (n: number) => `${Math.max(0, Math.floor(n)).toLocaleString("en-KE")} credit${Math.floor(n) === 1 ? "" : "s"}`;
export function whenText(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  return `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

// ---------- your payments ----------
export interface MyPayment { reference: string; kind: "plan" | "topup"; plan: string | null; credits: number; amount_kes: number; status: string; channel: string | null; created_at: string; paid_at: string | null }
export interface CreditUse { id: number; kind: string; model: string | null; amount: number; long: boolean; plan: string | null; refunded: boolean; note: string | null; at: string }
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
export async function myPayments(): Promise<MyPayment[]> { const { data } = await rpc("ai_my_payments", { p_limit: 100 }); return (data as MyPayment[] | null) ?? []; }
export async function myCreditHistory(): Promise<CreditUse[]> { const { data } = await rpc("ai_my_credit_history", { p_limit: 100 }); return (data as CreditUse[] | null) ?? []; }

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
/**
 * Pays from the Prime Pay wallet instead: Prime Pay (at /primepay on this same site, same accounts) asks for the
 * wallet PIN, charges the server's own price and adds the plan or credits through Aurora AI's own payment functions.
 * The session goes over in the #fragment, which never reaches a server.
 */
async function primePay(q: Record<string, string>): Promise<void> {
  const back = `${location.origin}${import.meta.env.BASE_URL || "/ai/"}`;
  const dest = `/checkout?${new URLSearchParams({ app: "aurora_ai", ...q, back }).toString()}`;
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  location.assign(s
    ? `/primepay/auth/handoff?to=${encodeURIComponent(dest)}#access_token=${encodeURIComponent(s.access_token)}&refresh_token=${encodeURIComponent(s.refresh_token)}`
    : `/primepay/login?next=${encodeURIComponent(dest)}`);
}
export type PayMethod = "mpesa" | "card" | "primepay";
/** Starts paying for a plan: Paystack's checkout (M-Pesa or card), or the Prime Pay wallet. Both bring you back to Aurora AI. */
export const startCheckout = (plan: CreditPlanId, method: PayMethod) =>
  method === "primepay" ? primePay({ kind: "plan", plan }) : checkout({ kind: "plan", plan, method });
/** Starts a credit top-up: KSh 100 gives 1,000 credits, which never expire. */
export const startTopup = (kes: number, method: PayMethod) =>
  method === "primepay" ? primePay({ kind: "topup", kes: String(kes) }) : checkout({ kind: "topup", kes, method });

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
