// HypeCraft (formerly Aurora Market) shared server helpers. Runs only inside Supabase Edge Functions — never in the browser.
// (Tables and functions keep their original bz_ prefix.)
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export const env = (k: string) => Deno.env.get(k) ?? "";
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

export const admin = (): SupabaseClient => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/** Returns the signed-in user from the request's JWT, or null. */
export async function userFrom(req: Request) {
  const h = req.headers.get("Authorization") ?? "";
  if (!h.startsWith("Bearer ")) return null;
  const { data } = await admin().auth.getUser(h.slice(7));
  return data.user ?? null;
}

/** Where Paystack sends the buyer back to. Only our own sites are allowed. */
const SITES = /^https:\/\/((www\.)?auroraprime\.co\.ke|aurora-empire\.vercel\.app|[a-z0-9-]+\.netlify\.app|[a-z0-9-]+--[a-z0-9-]+\.netlify\.app)$/;
export function siteUrl(req: Request) {
  const o = req.headers.get("Origin") ?? "";
  if (SITES.test(o) || /^http:\/\/localhost(:\d+)?$/.test(o)) return `${o}/hypecraft/`;
  return env("MARKET_SITE_URL") || "https://auroraprime.co.ke/hypecraft/";
}

/* ---------- crypto ---------- */
const enc = new TextEncoder();
export async function hmacSha512Hex(key: string, msg: string | Uint8Array) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, typeof msg === "string" ? enc.encode(msg) : new Uint8Array(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Constant-time string comparison (prevents timing attacks on signatures). */
export function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** Key used to sign M-Pesa callback URLs. Falls back to a key derived from the service-role secret. */
export const webhookKey = () => env("BAZAAR_WEBHOOK_SECRET") || `bz-cb:${env("SUPABASE_SERVICE_ROLE_KEY")}`;

/* ---------- providers ---------- */
/** Paystack handles cards AND M-Pesa. Uses a market-only key if set, otherwise Primegram's Paystack account. */
export const paystackKey = () => env("BAZAAR_PAYSTACK_SECRET_KEY") || env("PAYSTACK_SECRET_KEY");
export const isTestKey = () => paystackKey().startsWith("sk_test_");
/** Direct Safaricom Daraja is optional; Paystack is the default for M-Pesa. */
export const mpesaReady = () => !!(env("BAZAAR_MPESA_CONSUMER_KEY") && env("BAZAAR_MPESA_CONSUMER_SECRET") && env("BAZAAR_MPESA_PASSKEY"));
/** Simulated payments exist only while no payment provider has keys at all, and can be switched off. */
export const canSimulate = (method: "mpesa" | "card") =>
  env("BAZAAR_ALLOW_SIMULATION") !== "off" && !paystackKey() && (method === "card" || !mpesaReady());

export async function paystack(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.paystack.co${path}`, {
    ...init, headers: { Authorization: `Bearer ${paystackKey()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.status === false) throw new Error(body.message || `Paystack error ${r.status}`);
  return body.data;
}

const darajaBase = () => env("BAZAAR_MPESA_ENV") === "production" ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";
const shortcode = () => env("BAZAAR_MPESA_SHORTCODE") || "174379";
function eatTimestamp() { // Daraja wants yyyyMMddHHmmss in Kenyan time
  const d = new Date(Date.now() + 3 * 3600 * 1000); const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}
async function darajaToken() {
  const basic = btoa(`${env("BAZAAR_MPESA_CONSUMER_KEY")}:${env("BAZAAR_MPESA_CONSUMER_SECRET")}`);
  const r = await fetch(`${darajaBase()}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${basic}` } });
  const b = await r.json().catch(() => ({})); if (!b.access_token) throw new Error("M-Pesa sign-in failed"); return b.access_token as string;
}
async function daraja(path: string, body: Record<string, unknown>) {
  const ts = eatTimestamp(); const pw = btoa(shortcode() + env("BAZAAR_MPESA_PASSKEY") + ts);
  const r = await fetch(`${darajaBase()}${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${await darajaToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ BusinessShortCode: shortcode(), Password: pw, Timestamp: ts, ...body }),
  });
  return await r.json().catch(() => ({}));
}
export async function stkPush(phone: string, amount: number, ref: string, callbackUrl: string) {
  const b = await daraja("/mpesa/stkpush/v1/processrequest", {
    TransactionType: "CustomerPayBillOnline", Amount: Math.ceil(amount), PartyA: phone, PartyB: shortcode(), PhoneNumber: phone,
    CallBackURL: callbackUrl, AccountReference: ref.replace(/^BZ-/, "").slice(0, 12), TransactionDesc: "HypeCraft order",
  });
  if (b.ResponseCode !== "0") throw new Error(b.errorMessage || b.CustomerMessage || "M-Pesa could not send the prompt");
  return b.CheckoutRequestID as string;
}
/** Authoritative check with Safaricom: "0" = paid, null = still waiting, anything else = failed. */
export async function stkQuery(checkoutRequestId: string): Promise<string | null> {
  const b = await daraja("/mpesa/stkpushquery/v1/query", { CheckoutRequestID: checkoutRequestId });
  if (b.errorCode === "500.001.1001") return null; // "The transaction is being processed"
  return b.ResultCode !== undefined ? String(b.ResultCode) : null;
}

/** Normalises 07xx / 01xx / +2547xx to 2547xxxxxxxx, or returns null. */
export function kePhone(p: unknown) {
  const d = String(p ?? "").replace(/\D/g, "");
  const n = d.startsWith("254") ? d : d.startsWith("0") ? "254" + d.slice(1) : d.length === 9 ? "254" + d : d;
  return /^254[17]\d{8}$/.test(n) ? n : null;
}

/* ---------- AI (same free-first provider chain as Aurora AI) ---------- */
type Cand = { url: string; headers: Record<string, string>; model: string; extra?: Record<string, unknown> };
const bearer = (k: string) => ({ "Content-Type": "application/json", Authorization: `Bearer ${k}` });
function candidates(image: boolean): Cand[] {
  const groq = env("GROQ_API_KEY"), gem = env("GEMINI_API_KEY"), own = env("AI_API_KEY");
  const G = groq ? { url: "https://api.groq.com/openai/v1/chat/completions", headers: bearer(groq), model: env("GROQ_MODEL") || "openai/gpt-oss-120b", extra: { reasoning_effort: "low", include_reasoning: false } } : null;
  const M = gem ? { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", headers: bearer(gem), model: env("GEMINI_MODEL") || "gemini-flash-lite-latest", extra: { reasoning_effort: "low" } } : null;
  const O = own ? { url: `${(env("AI_BASE_URL") || "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`, headers: bearer(own), model: env("AI_MODEL") || "gpt-4o-mini" } : null;
  const list = (image ? [M, O] : [G, M, O]).filter(Boolean) as Cand[];
  list.push({ url: "https://text.pollinations.ai/openai", headers: { "Content-Type": "application/json" }, model: image ? "openai" : "openai-fast" });
  return list;
}
/** Asks the AI for a JSON object; returns null if every provider fails. */
export async function aiJson(system: string, user: unknown, image = false): Promise<Record<string, unknown> | null> {
  for (const c of candidates(image)) {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
      const r = await fetch(c.url, { method: "POST", headers: c.headers, signal: ctrl.signal, body: JSON.stringify({
        ...(c.extra ?? {}), model: c.model, temperature: 0.2,
        messages: [{ role: "system", content: system + "\nReply with one JSON object only. No markdown." }, { role: "user", content: user }],
      }) });
      clearTimeout(t);
      if (!r.ok) continue;
      const txt: string = (await r.json())?.choices?.[0]?.message?.content ?? "";
      const m = txt.match(/\{[\s\S]*\}/); if (!m) continue;
      return JSON.parse(m[0]);
    } catch { /* try next provider */ }
  }
  return null;
}
