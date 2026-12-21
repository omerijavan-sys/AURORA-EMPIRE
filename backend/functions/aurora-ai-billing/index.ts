/**
 * Aurora AI payments (Aurora AI 4.0): plans (Lite KSh 299, Pro 799, Ultra 1,999, Max 4,999 a month) and credit top-ups
 * (KSh 100 = 1,000 credits, never expire), by M-Pesa or card through Primegram X's Paystack account.
 *   checkout { kind: "plan", plan, method, return_url }        starts paying for a plan; returns Paystack's checkout address
 *   checkout { kind: "topup", kes, method, return_url }        starts a top-up (KSh 100 to 50,000, in hundreds)
 *   verify   { reference }                                     asks Paystack whether it was paid, and if so grants it
 *   sync                                                       checks this person's waiting payments of the last 3 days
 * Paystack's webhook (aurora-ai-paystack-webhook, through Primegram's paystack-webhook) grants payments too, so a payment
 * counts even if the person never comes back to the app. Either way the server asks Paystack first; the app's word is never
 * enough. Each plan payment buys 30 days with the plan's credits; it doesn't renew by itself, and a plan that isn't paid
 * again falls back to Free. Receipts go into Primegram's transactions table.
 * Deploy with verify_jwt = true. Needs PAYSTACK_SECRET_KEY (already set for Primegram X). PAYSTACK_PUBLIC_KEY isn't needed:
 * checkout runs on Paystack's own page.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { paystack, REF, service, settle } from "../_shared/aurora-ai-pay.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const PAID_PLANS = ["lite", "pro", "ultra", "max"];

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
      const kind = body.kind === "topup" ? "topup" : "plan";
      const plan = kind === "plan" ? String(body.plan ?? "") : null;
      if (kind === "plan" && !PAID_PLANS.includes(plan!)) return json({ error: "Pick Lite, Pro, Ultra or Max." }, 400);
      const kes = kind === "topup" ? Number(body.kes) : null;
      if (kind === "topup" && !(Number.isInteger(kes) && kes! >= 100 && kes! <= 50000 && kes! % 100 === 0)) return json({ error: "Top up between KSh 100 and KSh 50,000, in hundreds." }, 400);
      if (!/^\S+@\S+\.\S+$/.test(me.email)) return json({ error: "Your account needs an email address to pay. Add one in Primegram X settings." }, 400);
      // the database prices it and limits waiting payments (5 an hour)
      const { data: p, error: pe } = await admin.rpc("ai_payment_create", { p_user: me.id, p_kind: kind, p_plan: plan, p_kes: kes });
      if (pe || !p?.reference) {
        const msg = pe?.message ?? "";
        if (/Too many payments/.test(msg)) return json({ error: "You have a few payments waiting. Finish one, or try again in an hour." }, 429);
        console.error("payment create", msg); return json({ error: "Couldn't start the payment." }, 500);
      }
      const method = body.method === "card" ? "card" : body.method === "mpesa" ? "mpesa" : "any";
      const back = typeof body.return_url === "string" && /^https:\/\/[^\s]+$/.test(body.return_url) ? body.return_url : undefined;
      const item = kind === "plan" ? `Aurora AI ${plan![0].toUpperCase()}${plan!.slice(1)} (30 days)` : `Aurora AI ${Number(p.credits).toLocaleString("en-KE")} credits`;
      try {
        const d = await paystack("/transaction/initialize", {
          email: me.email, amount: p.amount_kes * 100, currency: "KES", reference: p.reference,
          channels: method === "card" ? ["card"] : method === "mpesa" ? ["mobile_money"] : ["mobile_money", "card"],
          metadata: { buyer_id: me.id, product: "aurora_ai", kind, plan, credits: p.credits, amount_kes: p.amount_kes, item,
            custom_fields: [{ display_name: kind === "plan" ? "Plan" : "Credits", variable_name: kind, value: item }] },
          ...(back ? { callback_url: back } : {}),
        });
        return json({ authorization_url: d.authorization_url, access_code: d.access_code, reference: p.reference, amount_kes: p.amount_kes, kind, plan, credits: p.credits });
      } catch (e) {
        await admin.rpc("_ai_payment_failed", { p_reference: p.reference, p_note: "Checkout didn't start" });
        throw e;
      }
    }

    if (action === "verify") {
      const reference = String(body.reference ?? "");
      if (!REF.test(reference)) return json({ error: "That isn't an Aurora AI payment." }, 400);
      return json(await settle(admin, reference, me.id));
    }

    if (action === "sync") {
      const { data: rows } = await admin.from("ai_payments").select("reference").eq("user_id", me.id).eq("status", "pending")
        .gt("created_at", new Date(Date.now() - 3 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(5);
      const results = [];
      for (const r of rows ?? []) results.push({ reference: r.reference, ...(await settle(admin, r.reference, me.id).catch((e) => ({ status: "error", error: e.message }))) });
      return json({ results });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("aurora-ai-billing", e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, (e as { status?: number }).status ?? 500);
  }
});
