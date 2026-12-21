/**
 * Aurora AI payments (plans and credit top-ups) through Primegram X's Paystack account, shared by aurora-ai-billing
 * (checkout, and checking when the person comes back) and aurora-ai-paystack-webhook (Paystack's own word).
 * A payment is only ever granted after the server asks Paystack about it with the secret key: never on the app's word,
 * and never on a webhook's body alone.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const REF = /^aai_[0-9a-f]{32}$/;
export const service = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// deno-lint-ignore no-explicit-any
export async function paystack(path: string, body?: unknown): Promise<any> {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) throw Object.assign(new Error("Payments aren't set up yet."), { status: 503 });
  const r = await fetch(`https://api.paystack.co${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d?.status) throw Object.assign(new Error(d?.message || `Paystack error (${r.status})`), { status: 502, paystack: r.status });
  return d.data;
}

const enc = new TextEncoder();
/** Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed with the secret key. */
export async function signatureOk(raw: string, signature: string | null): Promise<boolean> {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const want = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(raw)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const got = signature.toLowerCase();
  if (want.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export type PayResult = { status: "success" | "pending" | "failed" | "unknown"; duplicate?: boolean; kind?: string; plan?: string; credits?: number; error?: string; [k: string]: unknown };

/**
 * Asks Paystack about one Aurora AI payment and, when it is paid and matches what was started, grants it (once).
 * userId: only this person's payment (the app's check); omit for the webhook.
 */
// deno-lint-ignore no-explicit-any
export async function settle(admin: any, reference: string, userId?: string): Promise<PayResult> {
  const { data: pay } = await admin.from("ai_payments").select("reference, user_id, kind, plan, credits, amount_kes, status, created_at").eq("reference", reference).maybeSingle();
  if (!pay || (userId && pay.user_id !== userId)) return { status: "unknown" };
  if (pay.status === "paid") return { status: "success", duplicate: true, kind: pay.kind, plan: pay.plan ?? undefined, credits: pay.credits };
  let d;
  try { d = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`); }
  catch (e) {
    // Paystack doesn't know a payment that was never opened; give up on it after a day.
    const ps = (e as { paystack?: number }).paystack;
    if (ps === 400 || ps === 404) {
      if (Date.now() - new Date(pay.created_at).getTime() > 86400000) await admin.rpc("_ai_payment_failed", { p_reference: reference, p_note: "Never opened" });
      return { status: "pending" };
    }
    throw e;
  }
  if (d.status !== "success") {
    if (["failed", "reversed"].includes(d.status) || (d.status === "abandoned" && Date.now() - new Date(pay.created_at).getTime() > 86400000)) {
      await admin.rpc("_ai_payment_failed", { p_reference: reference, p_note: String(d.gateway_response ?? d.status).slice(0, 200) });
      return { status: "failed" };
    }
    return { status: "pending" };
  }
  const gross = Math.round(Number(d.amount)) / 100;
  const m = d.metadata && typeof d.metadata === "object" ? d.metadata : {};
  if (d.currency !== "KES" || String(d.reference) !== reference || m.buyer_id !== pay.user_id || m.kind !== pay.kind
      || (pay.kind === "plan" && m.plan !== pay.plan)) {
    console.error("payment does not match", reference);
    return { status: "failed", error: "This payment doesn't match what was started." };
  }
  const { data: r, error } = await admin.rpc("_ai_payment_paid", {
    p_reference: reference, p_gross: gross, p_channel: d.channel ?? null, p_fee: Math.round(Number(d.fees ?? 0)) / 100,
    p_raw: { id: d.id, paid_at: d.paid_at, channel: d.channel, card: d.authorization?.last4 ?? null },
  });
  if (error) { console.error("grant failed", reference, error.message); throw Object.assign(new Error("Paid, but it couldn't be added yet. Try again in a minute."), { status: 500 }); }
  if (r?.status !== "success") return { status: "failed", error: r?.error ?? "Payment refused" };
  return { ...r, status: "success" } as PayResult;
}
