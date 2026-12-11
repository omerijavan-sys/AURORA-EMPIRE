/**
 * Aurora AI plans (Premium, Pro, Ultra), paid by M-Pesa or card through Primegram X's Paystack account.
 *   checkout { plan, method: "mpesa" | "card" | "any", return_url }  starts a Paystack payment; returns its checkout address
 *   verify   { reference }                                             asks Paystack whether it was paid, and if so unlocks the plan
 *   sync                                                              checks this person's payments of the last 3 days
 * Each payment buys 30 days (no automatic renewal). Receipts go into Primegram's transactions table as "Aurora AI <plan>".
 * Primegram's own paystack-webhook ignores these payments (their references start with aai_), so this function confirms them
 * with Paystack itself: when the person comes back from checkout, and whenever the app opens.
 * Deploy with verify_jwt = true. Needs PAYSTACK_SECRET_KEY (already set for Primegram X).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const REF = /^aai_[0-9a-f]{32}$/;
const PAID_PLANS = ["premium", "pro", "ultra"];

const service = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

/** The signed-in person, from their Supabase session. */
async function caller(req: Request): Promise<{ id: string; email: string } | null> {
  const h = req.headers.get("Authorization");
  if (!h?.startsWith("Bearer ")) return null;
  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: h } }, auth: { persistSession: false } });
  const { data } = await anon.auth.getUser(h.slice(7));
  const u = data?.user;
  if (!u || (u as { is_anonymous?: boolean }).is_anonymous) return null;
  return { id: u.id, email: String(u.email ?? "").trim() };
}

// deno-lint-ignore no-explicit-any
async function paystack(path: string, body?: unknown): Promise<any> {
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

/** Checks one of this person's payments with Paystack and unlocks the plan when it is paid. */
// deno-lint-ignore no-explicit-any
async function verify(admin: any, userId: string, reference: string): Promise<Record<string, unknown>> {
  const { data: pay } = await admin.from("ai_plan_payments").select("reference, user_id, plan, amount_kes, status, created_at").eq("reference", reference).maybeSingle();
  if (!pay || pay.user_id !== userId) return { status: "unknown" };
  if (pay.status === "paid") return { status: "success", plan: pay.plan, duplicate: true };
  if (pay.status === "failed") return { status: "failed" };
  let d;
  try { d = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`); }
  catch (e) {
    // Paystack doesn't know a payment that was never opened; give up on it after a day.
    if ((e as { paystack?: number }).paystack === 400 || (e as { paystack?: number }).paystack === 404) {
      if (Date.now() - new Date(pay.created_at).getTime() > 86400000) await admin.from("ai_plan_payments").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
      return { status: "pending" };
    }
    throw e;
  }
  if (d.status !== "success") {
    if (["failed", "reversed"].includes(d.status) || (d.status === "abandoned" && Date.now() - new Date(pay.created_at).getTime() > 86400000)) {
      await admin.from("ai_plan_payments").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
      return { status: "failed" };
    }
    return { status: "pending" };
  }
  const gross = Math.round(Number(d.amount)) / 100;
  if (d.currency !== "KES" || d.metadata?.buyer_id !== userId || d.metadata?.plan !== pay.plan || String(d.reference) !== reference) {
    console.error("payment does not match", reference);
    return { status: "failed" };
  }
  const { data: r, error } = await admin.rpc("_ai_plan_paid", {
    p_reference: reference, p_gross: gross, p_channel: d.channel ?? null, p_fee: Math.round(Number(d.fees ?? 0)) / 100,
    p_raw: { id: d.id, paid_at: d.paid_at, channel: d.channel, card: d.authorization?.last4 ?? null },
  });
  if (error) { console.error("grant failed", reference, error.message); throw Object.assign(new Error("Paid, but the plan couldn't be switched on yet. Try again in a minute."), { status: 500 }); }
  if (r?.error) return { status: "failed", error: r.error };
  return { status: "success", plan: r.plan, until: r.until };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  try {
    const me = await caller(req);
    if (!me) return json({ error: "Sign in with your Primegram X account first." }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    const admin = service();

    if (action === "checkout") {
      const plan = String(body.plan ?? "");
      if (!PAID_PLANS.includes(plan)) return json({ error: "Pick Premium, Pro or Ultra." }, 400);
      if (!/^\S+@\S+\.\S+$/.test(me.email)) return json({ error: "Your account needs an email address to pay. Add one in Primegram X settings." }, 400);
      const { data: p } = await admin.from("ai_plans").select("plan, name, price_kes").eq("plan", plan).maybeSingle();
      if (!p || !(p.price_kes > 0)) return json({ error: "That plan isn't available." }, 400);
      // at most 5 unpaid checkouts an hour, so nobody fills the table
      const { count } = await admin.from("ai_plan_payments").select("reference", { count: "exact", head: true }).eq("user_id", me.id).eq("status", "pending").gt("created_at", new Date(Date.now() - 3600000).toISOString());
      if ((count ?? 0) >= 5) return json({ error: "You have a few payments waiting. Finish one, or try again in an hour." }, 429);
      const method = body.method === "card" ? "card" : body.method === "mpesa" ? "mpesa" : "any";
      const reference = `aai_${crypto.randomUUID().replace(/-/g, "")}`;
      const { error: insErr } = await admin.from("ai_plan_payments").insert({ reference, user_id: me.id, plan, amount_kes: p.price_kes });
      if (insErr) { console.error("payment insert", insErr.message); return json({ error: "Couldn't start the payment." }, 500); }
      const back = typeof body.return_url === "string" && /^https:\/\/[^\s]+$/.test(body.return_url) ? body.return_url : undefined;
      const d = await paystack("/transaction/initialize", {
        email: me.email, amount: p.price_kes * 100, currency: "KES", reference,
        channels: method === "card" ? ["card"] : method === "mpesa" ? ["mobile_money"] : ["mobile_money", "card"],
        metadata: { buyer_id: me.id, product: "aurora_ai", plan, amount_kes: p.price_kes, item: `Aurora AI ${p.name}`,
          custom_fields: [{ display_name: "Plan", variable_name: "plan", value: `Aurora AI ${p.name} (30 days)` }] },
        ...(back ? { callback_url: back } : {}),
      });
      return json({ authorization_url: d.authorization_url, access_code: d.access_code, reference, amount_kes: p.price_kes });
    }

    if (action === "verify") {
      const reference = String(body.reference ?? "");
      if (!REF.test(reference)) return json({ error: "That isn't an Aurora AI payment." }, 400);
      return json(await verify(admin, me.id, reference));
    }

    if (action === "sync") {
      const { data: rows } = await admin.from("ai_plan_payments").select("reference").eq("user_id", me.id).eq("status", "pending")
        .gt("created_at", new Date(Date.now() - 3 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(5);
      const results = [];
      for (const r of rows ?? []) results.push({ reference: r.reference, ...(await verify(admin, me.id, r.reference).catch((e) => ({ status: "error", error: e.message }))) });
      return json({ results });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("aurora-ai-billing", e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, (e as { status?: number }).status ?? 500);
  }
});
