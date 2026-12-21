import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Aurora AI 4.0 credits: your plan, plan credits (Free: 50 a day; paid plans: a month's worth) and top-up credits.
 * The server keeps the numbers (ai_my_account) and charges before each answer; the app only shows them.
 */
export interface MyCredits {
  plan: string; name: string; price_kes: number; features: string[]; admin: boolean;
  subscription_status: "none" | "active" | "expired"; subscription_end_date: string | null; next_credit_reset: string | null;
  credits_balance: number; topup_credits: number; daily_credits: number; daily_credits_used: number;
  /** what this period gives (Free: the day's 50) and what is left of it */
  period_credits: number; plan_left: number;
  /** plan credits left plus top-up credits */
  available: number;
  blocked?: boolean; blocked_until?: string | null; blocked_note?: string | null;
}

let mine: MyCredits | null = null;
const subs = new Set<() => void>();
const set = (m: MyCredits | null) => { mine = m; subs.forEach((f) => f()); };
export const getCredits = () => mine;
export const useCredits = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getCredits);
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

/** Loads your plan and credits (nothing when signed out). */
export async function refreshCredits(signedIn: boolean): Promise<void> {
  if (!signedIn) { set(null); return; }
  const { data } = await Promise.resolve(rpc("ai_my_account")).catch(() => ({ data: null }));
  set((data as MyCredits | null) ?? null);
}

/** The numbers the server sent back with a charge or an answer. */
export function noteCredits(u: Partial<MyCredits>) {
  if (!mine) return;
  const n = (v: unknown, d: number) => Number.isFinite(Number(v)) && v !== null && v !== undefined && v !== "" ? Number(v) : d;
  set({ ...mine, available: n(u.available, mine.available), plan_left: n(u.plan_left, mine.plan_left),
    topup_credits: n(u.topup_credits, mine.topup_credits), period_credits: n(u.period_credits, mine.period_credits) });
}

/** From the X-Credits-* headers of an answer from aurora-ai-chat. */
export function noteCreditHeaders(h: Headers) {
  if (h.get("X-Credits-Left") === null) return;
  noteCredits({ available: Number(h.get("X-Credits-Left")), plan_left: Number(h.get("X-Credits-Plan-Left")),
    topup_credits: Number(h.get("X-Credits-Topup")), period_credits: Number(h.get("X-Credits-Period")) });
}

/** Rough token count of a chat (about 4 characters a token; a photo counts as 1,500), as the server counts it. */
export function tokensOf(messages: { role: string; content: unknown }[]): number {
  let chars = 0, photos = 0;
  for (const m of messages) {
    if (typeof m.content === "string") chars += m.content.length;
    else if (Array.isArray(m.content)) for (const p of m.content as { type?: string; text?: string }[]) { if (p?.type === "text") chars += (p.text ?? "").length; else photos++; }
  }
  return Math.ceil(chars / 4) + photos * 1500;
}
