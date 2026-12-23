// backend/test/stub-supabase.mjs
var createClient = (url, key, opts) => globalThis.__mockClient(url, key, opts);

// backend/functions/_shared/aurora-ai-pay.ts
var REF = /^aai_[0-9a-f]{32}$/;
var service = () => createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
async function paystack(path, body) {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret) throw Object.assign(new Error("Payments aren't set up yet."), { status: 503 });
  const r = await fetch(`https://api.paystack.co${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : void 0
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d?.status) throw Object.assign(new Error(d?.message || `Paystack error (${r.status})`), { status: 502, paystack: r.status });
  return d.data;
}
var enc = new TextEncoder();
async function settle(admin, reference, userId) {
  const { data: pay } = await admin.from("ai_payments").select("reference, user_id, kind, plan, credits, amount_kes, status, created_at").eq("reference", reference).maybeSingle();
  if (!pay || userId && pay.user_id !== userId) return { status: "unknown" };
  if (pay.status === "paid") return { status: "success", duplicate: true, kind: pay.kind, plan: pay.plan ?? void 0, credits: pay.credits };
  let d;
  try {
    d = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
  } catch (e) {
    const ps = e.paystack;
    if (ps === 400 || ps === 404) {
      if (Date.now() - new Date(pay.created_at).getTime() > 864e5) await admin.rpc("_ai_payment_failed", { p_reference: reference, p_note: "Never opened" });
      return { status: "pending" };
    }
    throw e;
  }
  if (d.status !== "success") {
    if (["failed", "reversed"].includes(d.status) || d.status === "abandoned" && Date.now() - new Date(pay.created_at).getTime() > 864e5) {
      await admin.rpc("_ai_payment_failed", { p_reference: reference, p_note: String(d.gateway_response ?? d.status).slice(0, 200) });
      return { status: "failed" };
    }
    return { status: "pending" };
  }
  const gross = Math.round(Number(d.amount)) / 100;
  const m = d.metadata && typeof d.metadata === "object" ? d.metadata : {};
  if (d.currency !== "KES" || String(d.reference) !== reference || m.buyer_id !== pay.user_id || m.kind !== pay.kind || pay.kind === "plan" && m.plan !== pay.plan) {
    console.error("payment does not match", reference);
    return { status: "failed", error: "This payment doesn't match what was started." };
  }
  const { data: r, error } = await admin.rpc("_ai_payment_paid", {
    p_reference: reference,
    p_gross: gross,
    p_channel: d.channel ?? null,
    p_fee: Math.round(Number(d.fees ?? 0)) / 100,
    p_raw: { id: d.id, paid_at: d.paid_at, channel: d.channel, card: d.authorization?.last4 ?? null }
  });
  if (error) {
    console.error("grant failed", reference, error.message);
    throw Object.assign(new Error("Paid, but it couldn't be added yet. Try again in a minute."), { status: 500 });
  }
  if (r?.status !== "success") return { status: "failed", error: r?.error ?? "Payment refused" };
  return { ...r, status: "success" };
}

// backend/functions/aurora-ai-billing/index.ts
var cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
var json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
var PAID_PLANS = ["lite", "pro", "ultra", "max"];
async function caller(req) {
  const h = req.headers.get("Authorization");
  if (!h?.startsWith("Bearer ")) return null;
  const anon = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: h } }, auth: { persistSession: false } });
  const { data } = await anon.auth.getUser(h.slice(7));
  const u = data?.user;
  if (!u || u.is_anonymous) return null;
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
      if (kind === "plan" && !PAID_PLANS.includes(plan)) return json({ error: "Pick Lite, Pro, Ultra or Max." }, 400);
      const kes = kind === "topup" ? Number(body.kes) : null;
      if (kind === "topup" && !(Number.isInteger(kes) && kes >= 100 && kes <= 5e4 && kes % 100 === 0)) return json({ error: "Top up between KSh 100 and KSh 50,000, in hundreds." }, 400);
      if (!/^\S+@\S+\.\S+$/.test(me.email)) return json({ error: "Your account needs an email address to pay. Add one in Primegram X settings." }, 400);
      const { data: p, error: pe } = await admin.rpc("ai_payment_create", { p_user: me.id, p_kind: kind, p_plan: plan, p_kes: kes });
      if (pe || !p?.reference) {
        const msg = pe?.message ?? "";
        if (/Too many payments/.test(msg)) return json({ error: "You have a few payments waiting. Finish one, or try again in an hour." }, 429);
        console.error("payment create", msg);
        return json({ error: "Couldn't start the payment." }, 500);
      }
      const method = body.method === "card" ? "card" : body.method === "mpesa" ? "mpesa" : "any";
      const back = typeof body.return_url === "string" && /^https:\/\/[^\s]+$/.test(body.return_url) ? body.return_url : void 0;
      const item = kind === "plan" ? `Aurora AI ${plan[0].toUpperCase()}${plan.slice(1)} (30 days)` : `Aurora AI ${Number(p.credits).toLocaleString("en-KE")} credits`;
      try {
        const d = await paystack("/transaction/initialize", {
          email: me.email,
          amount: p.amount_kes * 100,
          currency: "KES",
          reference: p.reference,
          channels: method === "card" ? ["card"] : method === "mpesa" ? ["mobile_money"] : ["mobile_money", "card"],
          metadata: {
            buyer_id: me.id,
            product: "aurora_ai",
            kind,
            plan,
            credits: p.credits,
            amount_kes: p.amount_kes,
            item,
            custom_fields: [{ display_name: kind === "plan" ? "Plan" : "Credits", variable_name: kind, value: item }]
          },
          ...back ? { callback_url: back } : {}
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
      const { data: rows } = await admin.from("ai_payments").select("reference").eq("user_id", me.id).eq("status", "pending").gt("created_at", new Date(Date.now() - 3 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(5);
      const results = [];
      for (const r of rows ?? []) results.push({ reference: r.reference, ...await settle(admin, r.reference, me.id).catch((e) => ({ status: "error", error: e.message })) });
      return json({ results });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("aurora-ai-billing", e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, e.status ?? 500);
  }
});
