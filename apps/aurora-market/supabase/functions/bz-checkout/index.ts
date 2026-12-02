// Aurora Market checkout. The client sends only product ids, sizes, quantities and an idempotency key.
// Prices and totals come from Postgres (bz_create_checkout) — any client price is ignored.
// Payments: Paystack for card AND M-Pesa (STK prompt via Paystack mobile money). Direct Daraja only if its keys are set.
import { admin, canSimulate, CORS, env, hmacSha512Hex, isTestKey, json, kePhone, mpesaReady, paystack, paystackKey, siteUrl, stkPush, stkQuery, userFrom, webhookKey } from "../_shared/bz.ts";

const FRIENDLY: Record<string, string> = {
  NOT_AVAILABLE: "One of the items is no longer available.", BAD_CART: "Your bag is empty or too big.", BAD_QTY: "Quantities must be between 1 and 10.",
  BAD_PHONE: "Enter a Safaricom number like 0712 345 678.", BAD_METHOD: "Choose M-Pesa or card.", OWN_PRODUCT: "You can't buy from your own store.",
  DROP_ENDED: "That live drop has ended.", AUTH_REQUIRED: "Sign in to check out.",
};
const friendly = (m: string) => {
  const [code, extra] = m.split(":");
  if (code === "SOLD_OUT") return `${extra} just sold out.`;
  if (code === "PICK_SIZE") return `Pick a size for ${extra}.`;
  return FRIENDLY[code] ?? "Checkout failed. Please try again.";
};
const viaPaystack = (method: string) => !!paystackKey() && (method === "card" || !mpesaReady());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => ({}));
  const action = body.action ?? "create";

  // Public: tells the app which payment mode is live (never reveals keys).
  if (action === "config") {
    return json({ provider: paystackKey() ? "paystack" : mpesaReady() ? "daraja" : "none", test: paystackKey() ? isTestKey() : env("BAZAAR_MPESA_ENV") !== "production", simulate: canSimulate("mpesa") });
  }

  const user = await userFrom(req);
  if (!user) return json({ error: "Sign in to check out." }, 401);
  const db = admin();

  // ---------- create ----------
  if (action === "create") {
    const idem = String(body.idempotency_key ?? req.headers.get("Idempotency-Key") ?? "");
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(idem)) return json({ error: "Missing idempotency key." }, 400);
    const method = body.method === "card" ? "card" : "mpesa";
    const phone = method === "mpesa" ? kePhone(body.phone) : null;
    if (method === "mpesa" && !phone) return json({ error: FRIENDLY.BAD_PHONE }, 400);
    const items = Array.isArray(body.items) ? body.items.slice(0, 20).map((i: Record<string, unknown>) => ({
      product_id: String(i.product_id ?? ""), qty: Math.max(1, Math.min(10, Number(i.qty) || 1)),
      size: i.size ? String(i.size).slice(0, 10) : null, drop_id: i.drop_id ? String(i.drop_id) : null,
    })) : [];
    const d = body.delivery ?? {};
    const delivery = { name: String(d.name ?? "").slice(0, 60), city: String(d.city ?? "").slice(0, 40), address: String(d.address ?? "").slice(0, 160), notes: String(d.notes ?? "").slice(0, 160) };

    const { data: ck, error } = await db.rpc("bz_create_checkout", { p_buyer: user.id, p_items: items, p_method: method, p_phone: phone, p_delivery: delivery, p_idem: idem });
    if (error) return json({ error: friendly(error.message) }, 409);
    if (ck.replayed) return json({ checkout: ck, next: { type: ck.status === "paid" ? "paid" : "pending" } });

    try {
      // M-Pesa through Paystack: Paystack sends the STK prompt to the buyer's phone.
      if (method === "mpesa" && viaPaystack("mpesa")) {
        const tx = await paystack("/charge", { method: "POST", body: JSON.stringify({
          email: user.email, amount: ck.total_kes * 100, currency: "KES", reference: ck.payment_ref,
          mobile_money: { phone: "+" + phone, provider: "mpesa" }, metadata: { checkout_id: ck.checkout_id, app: "aurora-market" },
        }) });
        await db.from("bz_checkouts").update({ provider_ref: `PS:${tx?.id ?? ""}` }).eq("id", ck.checkout_id);
        if (tx?.status === "failed") throw new Error(tx.gateway_response || "M-Pesa declined the request");
        const shown = phone!.replace(/^254/, "0").replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3");
        return json({ checkout: ck, next: { type: "stk", message: tx?.display_text || `Check your phone (${shown}) and enter your M-Pesa PIN there.` } });
      }
      // Direct Daraja (optional, only when its own keys exist and Paystack is not set).
      if (method === "mpesa" && mpesaReady()) {
        const sig = await hmacSha512Hex(webhookKey(), ck.payment_ref);
        const cb = `${env("SUPABASE_URL")}/functions/v1/bz-mpesa-callback?ref=${encodeURIComponent(ck.payment_ref)}&sig=${sig}`;
        const reqId = await stkPush(phone!, ck.total_kes, ck.payment_ref, cb);
        await db.from("bz_checkouts").update({ provider_ref: reqId }).eq("id", ck.checkout_id);
        return json({ checkout: ck, next: { type: "stk", message: "Check your phone and enter your M-Pesa PIN there." } });
      }
      if (method === "card" && viaPaystack("card")) {
        const tx = await paystack("/transaction/initialize", { method: "POST", body: JSON.stringify({
          email: user.email, amount: ck.total_kes * 100, currency: "KES", reference: ck.payment_ref,
          callback_url: `${siteUrl(req)}?paid=${ck.payment_ref}`, channels: ["card", "mobile_money"],
          metadata: { checkout_id: ck.checkout_id, app: "aurora-market" },
        }) });
        return json({ checkout: ck, next: { type: "redirect", url: tx.authorization_url } });
      }
      if (canSimulate(method)) return json({ checkout: ck, next: { type: "simulate" } });
      return json({ error: "Payments are not set up yet." }, 503);
    } catch (e) {
      await db.rpc("bz_mark_failed", { p_ref: ck.payment_ref, p_reason: e instanceof Error ? e.message : "init failed" });
      return json({ error: e instanceof Error ? e.message : "Payment could not start." }, 502);
    }
  }

  // Load a checkout that belongs to this buyer
  const ref = String(body.payment_ref ?? "");
  const { data: ck } = await db.from("bz_checkouts").select("*").eq("payment_ref", ref).eq("buyer_id", user.id).maybeSingle();
  if (!ck) return json({ error: "Checkout not found." }, 404);
  if (ck.status === "paid") return json({ status: "paid" });

  // ---------- verify: ask the provider directly (covers missed webhooks) ----------
  if (action === "verify") {
    try {
      if (viaPaystack(ck.method) || String(ck.provider_ref ?? "").startsWith("PS:")) {
        const tx = await paystack(`/transaction/verify/${encodeURIComponent(ref)}`);
        if (tx.status === "success" && tx.currency === "KES" && tx.reference === ref) {
          const r = await db.rpc("bz_mark_paid", { p_ref: ref, p_amount_kes: Math.floor(tx.amount / 100), p_provider_ref: String(tx.id), p_is_test: tx.domain === "test" });
          return json({ status: r.data === "paid" || r.data === "already_paid" ? "paid" : r.data });
        }
        if (tx.status === "failed" || tx.status === "abandoned" || tx.status === "reversed") { await db.rpc("bz_mark_failed", { p_ref: ref, p_reason: `paystack:${tx.status}` }); return json({ status: "failed", reason: tx.gateway_response }); }
      } else if (ck.method === "mpesa" && mpesaReady() && ck.provider_ref) {
        const code = await stkQuery(ck.provider_ref);
        if (code === "0") {
          const r = await db.rpc("bz_mark_paid", { p_ref: ref, p_amount_kes: ck.total_kes, p_provider_ref: ck.provider_ref, p_is_test: env("BAZAAR_MPESA_ENV") !== "production" });
          return json({ status: r.data === "paid" || r.data === "already_paid" ? "paid" : r.data });
        }
        if (code !== null) { await db.rpc("bz_mark_failed", { p_ref: ref, p_reason: `mpesa:${code}` }); return json({ status: "failed" }); }
      }
    } catch { /* still waiting */ }
    return json({ status: ck.status });
  }

  // ---------- simulate: TEST MODE ONLY, while no provider has keys ----------
  if (action === "simulate") {
    if (!canSimulate(ck.method)) return json({ error: "Test payments are off." }, 403);
    if (ck.status !== "pending") return json({ error: "This checkout has expired." }, 409);
    const r = await db.rpc("bz_mark_paid", { p_ref: ref, p_amount_kes: ck.total_kes, p_provider_ref: `SIM-${crypto.randomUUID().slice(0, 8)}`, p_is_test: true });
    return json({ status: r.data === "paid" ? "paid" : r.data, test: true });
  }
  return json({ error: "Unknown action" }, 400);
});
