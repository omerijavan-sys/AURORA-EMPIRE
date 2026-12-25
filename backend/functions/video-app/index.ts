/**
 * BlockTown Stories (the video app): accounts, daily limits, payments and admin.
 *
 * Callers:
 * - The app, with the key of its Aurora sign-in ("token"): me, history, report, checkout, verify, cancel and, for admins, admin.
 * - The website's own server (/api/blocktown), before it spends anything: story, start, refund.
 * - Paystack, by way of Primegram X's paystack-webhook: the account has one webhook address, and it passes on every
 *   message about the video app unchanged, with Paystack's signature.
 *
 * The database decides everything (backend/migrations/20261224180000_video_app.sql); nobody's word is taken for a payment:
 * Paystack is always asked, and a payment counts once. Deploy with verify_jwt = false: Paystack has no Supabase session, and
 * people are checked here by their Aurora key.
 * Secrets: PAYSTACK_SECRET_KEY (already set for Primegram X). Optional: ADMIN_EMAILS (comma separated, on top of Primegram's
 * admin role), VIDEO_FREE_STORIES_PER_DAY (AI scripts a day for all free users together, 20 if unset).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
/** What each refusal is on the wire. The app reads "code". */
const STATUS: Record<string, number> = { signin: 401, forbidden: 403, banned: 403, plan: 402, limit: 402, stories: 402, busy: 402, queue: 429, slow: 429, bad: 400, admin: 400 };
const SITES = ["https://auroraprime.co.ke", "https://www.auroraprime.co.ke", "https://aurora-empire.vercel.app"];
const REF = /^vid_[0-9a-f]{32}$/;
const NAMES: Record<string, string> = { creator: "Creator", studio: "Studio" };

// deno-lint-ignore no-explicit-any
type Any = any;
const service = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const admins = () => (Deno.env.get("ADMIN_EMAILS") ?? "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => x.includes("@"));
const text = (v: unknown, max: number) => (typeof v === "string" && v ? v.slice(0, max) : null);

async function db(name: string, args: Record<string, unknown>): Promise<Any> {
  const { data, error } = await service().rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

class PaystackError extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function paystack(path: string, body?: unknown): Promise<Any> {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) throw new PaystackError("Payments are not set up yet.", 503);
  const r = await fetch(`https://api.paystack.co${path}`, {
    method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.status) throw new PaystackError(d?.message ?? "no answer", r.status);
  return d.data;
}

/** Paystack signs every message with HMAC-SHA512 of its exact text and the account's secret key. */
async function signed(raw: string, signature: string): Promise<boolean> {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["verify"]);
  return await crypto.subtle.verify("HMAC", key, Uint8Array.from(signature.match(/../g)!, (x) => parseInt(x, 16)), enc.encode(raw));
}

const planCode = (d: Any): string | null => (typeof d?.plan === "string" ? d.plan : d?.plan?.plan_code) || d?.plan_object?.plan_code || null;

async function stopCard(code: string, token: string | null): Promise<void> {
  const mail = token ?? (await paystack(`/subscription/${encodeURIComponent(code)}`)).email_token;
  await paystack("/subscription/disable", { code, token: mail });
}
/** Stops the card of somebody, if it renews. */
async function stopRenewal(userId: string): Promise<boolean> {
  const admin = service();
  const { data: s } = await admin.from("video_subscriptions").select("subscription_code, email_token, status").eq("user_id", userId).maybeSingle();
  if (!s || s.status === "cancelled") return false;
  await stopCard(s.subscription_code, s.email_token);
  await admin.from("video_subscriptions").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("user_id", userId);
  return true;
}

/** Asks Paystack about one payment and, when it is really paid, gives what was bought. Once. */
async function settle(reference: string): Promise<{ status: string; plan?: string; duplicate?: boolean }> {
  const own = REF.test(reference);
  let d: Any;
  try { d = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`); } catch (e) {
    // Paystack does not know a checkout nobody opened.
    if (e instanceof PaystackError && (e.status === 400 || e.status === 404)) return { status: "pending" };
    throw e;
  }
  if (String(d.reference) !== reference || d.currency !== "KES") return { status: "failed" };
  if (d.status !== "success") {
    if (own && (d.status === "failed" || d.status === "reversed")) {
      await db("video_not_paid", { p_reference: reference, p_status: "failed", p_note: String(d.gateway_response ?? d.status) });
      return { status: "failed" };
    }
    return { status: "pending" };
  }
  const paid = Math.round(Number(d.amount)) / 100, customer = d.customer?.customer_code ?? null, last4 = d.authorization?.last4 ?? null;
  return own
    ? await db("video_paid", { p_reference: reference, p_amount: paid, p_channel: d.channel ?? null, p_customer: customer, p_last4: d.channel === "card" ? last4 : null })
    : await db("video_renewed", { p_reference: reference, p_plan_code: planCode(d), p_customer: customer, p_amount: paid, p_last4: last4 });
}

/** A card subscription began, ended or could not be charged. */
async function subscription(event: string, d: Any): Promise<void> {
  const admin = service(), code = String(d.subscription_code ?? d.subscription?.subscription_code ?? "");
  if (!code) return;
  if (event !== "subscription.create") {
    const status = event === "invoice.payment_failed" ? "past_due" : "cancelled";
    await admin.from("video_subscriptions").update({ status, updated_at: new Date().toISOString() }).eq("subscription_code", code).neq("status", "cancelled");
    return;
  }
  const { data: plan } = await admin.from("video_plans").select("id").eq("paystack_plan_code", planCode(d) ?? "").maybeSingle();
  const { data: pay } = await admin.from("video_payments").select("user_id").eq("customer_code", d.customer?.customer_code ?? "").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!plan || !pay) throw new Error(`subscription of nobody we know: ${code}`);
  const { data: old } = await admin.from("video_subscriptions").select("subscription_code, email_token, status").eq("user_id", pay.user_id).maybeSingle();
  // A new plan replaces the old one, so nobody is charged for two.
  if (old && old.subscription_code !== code && old.status !== "cancelled") await stopCard(old.subscription_code, old.email_token).catch((e) => console.error("old subscription", e.message));
  const { error } = await admin.from("video_subscriptions").upsert({
    user_id: pay.user_id, plan: plan.id, subscription_code: code, email_token: d.email_token ?? null, status: "active",
    card_last4: d.authorization?.last4 ?? null, next_payment_at: d.next_payment_date ?? null, updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
}

async function webhook(raw: string, signature: string): Promise<Response> {
  if (raw.length > 200_000 || !(await signed(raw, signature))) return json({ error: "Invalid signature" }, 401);
  let e: Any;
  try { e = JSON.parse(raw); } catch { return json({ error: "Bad body" }, 400); }
  try {
    if (e.event === "charge.success" || e.event === "charge.failed") {
      const reference = String(e.data?.reference ?? "");
      if (reference) await settle(reference);
    } else if (["subscription.create", "subscription.disable", "subscription.not_renew", "invoice.payment_failed"].includes(e.event)) await subscription(e.event, e.data ?? {});
    return json({ received: true });
  } catch (error) {
    console.error("video-app webhook", e.event, (error as Error).message);
    return json({ error: "Try again" }, 500); // Paystack sends it again later
  }
}

/** Starts a payment and returns the address of Paystack's own checkout page. M-Pesa pays once; a card renews by itself. */
async function checkout(body: Any, token: string | null): Promise<Response> {
  const card = body.method === "card", admin = service();
  const p = await db("video_checkout", { p_token: token, p_admins: admins(), p_plan: String(body.plan ?? ""), p_auto: card });
  if (p.code) return json(p, STATUS[p.code] ?? 400);
  if (!/^\S+@\S+\.\S+$/.test(p.email ?? "")) return json({ code: "bad", error: "Your account needs an email address to pay. Add one in Primegram X." }, 400);
  const name = `BlockTown Stories ${NAMES[p.plan]} (${p.period === "week" ? "1 week" : "1 month"})`;
  try {
    let code: string | null = p.plan_code;
    if (card) {
      if (!code) {
        code = (await paystack("/plan", { name, interval: p.period === "week" ? "weekly" : "monthly", amount: p.amount * 100, currency: "KES" })).plan_code as string;
        await admin.from("video_plans").update({ paystack_plan_code: code }).eq("id", body.plan);
      }
      // Renewals carry no name, only the customer, so remember who that is before the first charge.
      const customer = await paystack("/customer", { email: p.email });
      await admin.from("video_payments").update({ customer_code: customer.customer_code }).eq("paystack_reference", p.reference);
    }
    const site = SITES.includes(body.site) ? body.site : SITES[0], back = `${site}/blocktown/payment`;
    const d = await paystack("/transaction/initialize", {
      email: p.email, amount: p.amount * 100, currency: "KES", reference: p.reference, callback_url: back, channels: card ? ["card"] : ["mobile_money"], ...(card ? { plan: code } : {}),
      metadata: { product: "video_app", buyer_id: p.user, item: name, cancel_action: `${back}?reference=${p.reference}&cancelled=1`, custom_fields: [{ display_name: "Plan", variable_name: "plan", value: name }] },
    });
    return json({ url: d.authorization_url, reference: p.reference });
  } catch (e) {
    await db("video_not_paid", { p_reference: p.reference, p_status: "failed", p_note: "Checkout did not start" });
    console.error("video-app checkout", (e as Error).message);
    return json({ code: "paystack", error: "Paystack did not answer. Nothing was charged. Please try again." }, 502);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const raw = await req.text(), signature = req.headers.get("x-paystack-signature");
  if (signature !== null) return await webhook(raw, signature);
  if (raw.length > 20_000) return json({ code: "bad", error: "That is too long." }, 413);
  let body: Any;
  try { body = JSON.parse(raw); } catch { return json({ code: "bad", error: "Bad request" }, 400); }
  const token = text(body?.token, 100), who = { p_token: token, p_admins: admins() };
  const answer = (d: Any) => json(d, d?.code ? STATUS[d.code] ?? 400 : 200);
  try {
    switch (body?.action) {
      case "me": return answer(await db("video_me", who));
      case "history": return answer(await db("video_history", { p_token: token }));
      case "story": {
        const share = Number(Deno.env.get("VIDEO_FREE_STORIES_PER_DAY"));
        return answer(await db("video_story", { ...who, p_later: body.later === true, p_free_share: Number.isInteger(share) && share > 0 ? share : 20 }));
      }
      case "start": return answer(await db("video_start", { ...who, p_hash: text(body.hash, 64), p_title: text(body.title, 120), p_series: text(body.series, 60), p_part: Number.isInteger(body.part) ? body.part : null, p_device: text(body.device, 64), p_net: text(body.net, 64) }));
      case "refund": return json({ refunded: await db("video_refund", { p_receipt: text(body.receipt, 64), p_error: text(body.error, 300) }) });
      case "report": {
        const t = body.timing;
        // One log line per export, so export speed shows in the function's logs. Only numbers and the video's id.
        if (t && typeof t === "object") console.log("export-timing", JSON.stringify({
          id: /^[0-9a-f-]{36}$/.test(body.id ?? "") ? body.id : null, ok: body.ok === true,
          seconds: Number.isFinite(t.seconds) ? Math.min(Math.max(t.seconds, 0), 36000) : null,
          frames: Number.isInteger(t.frames) ? Math.min(Math.max(t.frames, 0), 1e6) : null,
          width: t.width === 720 || t.width === 1080 ? t.width : null,
          where: ["worker", "page", "live"].includes(t.where) ? t.where : null,
          ahead: t.ahead === true, software: t.software === true, phone: t.phone === true,
        }));
        return answer(await db("video_report", { ...who, p_id: /^[0-9a-f-]{36}$/.test(body.id ?? "") ? body.id : null, p_ok: body.ok === true, p_error: text(body.error, 300) }));
      }
      case "checkout": return await checkout(body, token);
      case "verify": {
        // Also without signing in: on a phone the payment page may open in another browser. A paid plan always goes to whoever started the payment.
        const reference = String(body.reference ?? "");
        if (!REF.test(reference)) return json({ code: "bad", error: "That is not one of our payments." }, 400);
        const r = await settle(reference);
        if (body.cancelled === true && r.status === "pending") { await db("video_not_paid", { p_reference: reference, p_status: "cancelled", p_note: "Cancelled at the checkout" }); return json({ status: "cancelled" }); }
        return json(r);
      }
      case "cancel": {
        const me = await db("video_whoami", { p_token: token });
        if (!me) return answer({ code: "signin", error: "Sign in to go on." });
        await stopRenewal(me);
        return answer(await db("video_me", who));
      }
      case "admin": {
        const what = String(body.what ?? ""), d = await db("video_admin", { ...who, p_action: what, p_args: body.args && typeof body.args === "object" ? body.args : {} });
        // Nobody pays on for a plan that was taken away.
        if (d.ok && (what === "ban" || what === "revoke")) await stopRenewal(d.user).catch((e) => { console.error("stop renewal", e.message); d.warning = "The card at Paystack could not be stopped. Do it in the Paystack dashboard."; });
        return answer(d);
      }
      default: return json({ code: "bad", error: "Unknown action" }, 400);
    }
  } catch (e) {
    console.error("video-app", body?.action, (e as Error).message);
    return json({ code: "server", error: "Something went wrong on our side. Please try again." }, 500);
  }
});
