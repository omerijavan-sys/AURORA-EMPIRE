// HypeCraft checkout. The client sends only product ids, sizes, quantities and an idempotency key.
// Prices and totals come from Postgres (bz_create_checkout) — any client price is ignored.
// Payments: Primegram's Paystack account, on Paystack's secure checkout page (the same way Primegram itself takes
// payments): M-Pesa or card. Paystack's webhook points at Primegram, so every payment is confirmed by asking Paystack
// directly (verify), when the buyer comes back and again whenever they open the app (sweep).
// Direct Safaricom Daraja is used only if its own keys are set and Paystack is not.
import { admin, canSimulate, CORS, env, hmacSha512Hex, isTestKey, json, kePhone, mpesaReady, paystack, paystackKey, siteUrl, stkPush, stkQuery, userFrom, webhookKey } from "../_shared/bz.ts";

const FRIENDLY: Record<string, string> = {
  NOT_AVAILABLE: "One of the items is no longer available.", BAD_CART: "Your bag is empty or too big.", BAD_QTY: "Quantities must be between 1 and 10.",
  BAD_PHONE: "Enter a Safaricom number like 0712 345 678.", BAD_METHOD: "Choose M-Pesa or card.", OWN_PRODUCT: "You can't buy from your own store.",
  DROP_ENDED: "That live drop has ended.", AUTH_REQUIRED: "Sign in to check out.",
};
const STATUS_OUT: Record<string, string> = { paid: "paid", already_paid: "paid", late_refund_due: "late_refund_due", amount_mismatch: "failed", checkout_failed: "failed" };
const friendly = (m: string) => {
  const [code, extra] = m.split(":");
  if (code === "SOLD_OUT") return `${extra} just sold out.`;
  if (code === "PICK_SIZE") return `Pick a size for ${extra}.`;
  if (code === "DEMO_ITEM") return `${extra} is a demo listing and isn't for sale.`;
  return FRIENDLY[code] ?? "Checkout failed. Please try again.";
};
const viaPaystack = (_method: string) => !!paystackKey();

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
    // Paystack's page asks for the M-Pesa number itself; a number given here is only checked and remembered.
    const rawPhone = method === "mpesa" && String(body.phone ?? "").trim() ? String(body.phone) : "";
    const phone = rawPhone ? kePhone(rawPhone) : null;
    if (rawPhone && !phone) return json({ error: FRIENDLY.BAD_PHONE }, 400);
    if (method === "mpesa" && !phone && !paystackKey() && mpesaReady()) return json({ error: FRIENDLY.BAD_PHONE }, 400);
    const items = Array.isArray(body.items) ? body.items.slice(0, 20).map((i: Record<string, unknown>) => ({
      product_id: String(i.product_id ?? ""), qty: Math.max(1, Math.min(10, Number(i.qty) || 1)),
      size: i.size ? String(i.size).slice(0, 10) : null, drop_id: i.drop_id ? String(i.drop_id) : null,
    })) : [];
    const d = body.delivery ?? {};
    const delivery = { name: String(d.name ?? "").slice(0, 60), city: String(d.city ?? "").slice(0, 40), address: String(d.address ?? "").slice(0, 160), notes: String(d.notes ?? "").slice(0, 160) };

    const { data: ck, error } = await db.rpc("bz_create_checkout", { p_buyer: user.id, p_items: items, p_method: method, p_phone: phone, p_delivery: delivery, p_idem: idem });
    if (error) return json({ error: friendly(error.message) }, 409);
    // Prime Pay wallet: the buyer pays this checkout on auroraprime.co.ke/primepay (PIN there); Prime Pay then calls
    // bz_mark_paid itself, so no Paystack page is started here.
    if (body.pay_with === "prime_pay") return json({ checkout: ck, next: { type: ck.status === "paid" ? "paid" : "prime_pay" } });
    if (ck.replayed) return json({ checkout: ck, next: { type: ck.status === "paid" ? "paid" : "pending" } });

    try {
      // Paystack's secure checkout page: M-Pesa (mobile money) or card, like every Primegram payment.
      if (viaPaystack(method)) {
        const tx = await paystack("/transaction/initialize", { method: "POST", body: JSON.stringify({
          email: user.email || `buyer-${user.id.slice(0, 8)}@auroraprime.co.ke`, amount: ck.total_kes * 100, currency: "KES", reference: ck.payment_ref,
          callback_url: `${siteUrl(req)}?paid=${ck.payment_ref}`, channels: method === "mpesa" ? ["mobile_money"] : ["card"],
          metadata: { checkout_id: ck.checkout_id, app: "hypecraft", buyer_id: user.id, phone },
        }) });
        await db.from("bz_checkouts").update({ provider_ref: `PS:${tx?.access_code ?? ""}` }).eq("id", ck.checkout_id);
        return json({ checkout: ck, next: { type: "redirect", url: tx.authorization_url } });
      }
      // Direct Daraja (optional, only when its own keys exist and Paystack is not set).
      if (method === "mpesa" && mpesaReady() && phone) {
        const sig = await hmacSha512Hex(webhookKey(), ck.payment_ref);
        const cb = `${env("SUPABASE_URL")}/functions/v1/bz-mpesa-callback?ref=${encodeURIComponent(ck.payment_ref)}&sig=${sig}`;
        const reqId = await stkPush(phone!, ck.total_kes, ck.payment_ref, cb);
        await db.from("bz_checkouts").update({ provider_ref: reqId }).eq("id", ck.checkout_id);
        return json({ checkout: ck, next: { type: "stk", message: "Check your phone and enter your M-Pesa PIN there." } });
      }
      if (canSimulate(method)) return json({ checkout: ck, next: { type: "simulate" } });
      return json({ error: "Payments are not set up yet." }, 503);
    } catch (e) {
      await db.rpc("bz_mark_failed", { p_ref: ck.payment_ref, p_reason: e instanceof Error ? e.message : "init failed" });
      return json({ error: e instanceof Error ? e.message : "Payment could not start." }, 502);
    }
  }

  // ---------- sweep: re-check this buyer's unconfirmed payments (someone may have paid and never come back) ----------
  if (action === "sweep") {
    const since = new Date(Date.now() - 3 * 86400e3).toISOString();
    const { data: open } = await db.from("bz_checkouts").select("*").eq("buyer_id", user.id).in("status", ["pending", "expired"])
      .gte("created_at", since).order("created_at", { ascending: false }).limit(5);
    const out: Record<string, string> = {};
    for (const c of open ?? []) {
      // an expired checkout that Paystack already reported as failed needs no second look
      if (c.status === "expired" && (!String(c.provider_ref ?? "").startsWith("PS:") || /^PS:(failed|reversed)$/.test(c.provider_ref))) continue;
      out[c.payment_ref] = (await check(db, c)).status;
    }
    return json({ checked: out });
  }

  // Load a checkout that belongs to this buyer
  const ref = String(body.payment_ref ?? "");
  const { data: ck } = await db.from("bz_checkouts").select("*").eq("payment_ref", ref).eq("buyer_id", user.id).maybeSingle();
  if (!ck) return json({ error: "Checkout not found." }, 404);
  if (ck.status === "paid") return json({ status: "paid" });

  // ---------- verify: ask the provider directly (Paystack's webhook goes to Primegram, not here) ----------
  if (action === "verify") {
    return json(await check(db, ck));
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

/** Asks the payment provider about one checkout and records the answer: paid | failed | late_refund_due | the checkout's own status. */
// deno-lint-ignore no-explicit-any
async function check(db: any, ck: any): Promise<{ status: string; reason?: string }> {
  const ref = ck.payment_ref as string;
  try {
    if (viaPaystack(ck.method) || String(ck.provider_ref ?? "").startsWith("PS:")) {
      const tx = await paystack(`/transaction/verify/${encodeURIComponent(ref)}`);
      if (tx.status === "success" && tx.currency === "KES" && tx.reference === ref) {
        const r = await db.rpc("bz_mark_paid", { p_ref: ref, p_amount_kes: Math.floor(tx.amount / 100), p_provider_ref: `PS:${tx.id}`, p_is_test: tx.domain === "test" });
        return { status: STATUS_OUT[String(r.data)] ?? ck.status };
      }
      // "abandoned" only means the buyer hasn't finished on Paystack's page yet; the checkout expires by itself.
      if (tx.status === "failed" || tx.status === "reversed") {
        if (ck.status === "pending") await db.rpc("bz_mark_failed", { p_ref: ref, p_reason: `PS:${tx.status}` });
        return { status: "failed", reason: tx.gateway_response || undefined };
      }
    } else if (ck.method === "mpesa" && mpesaReady() && ck.provider_ref) {
      const code = await stkQuery(ck.provider_ref);
      if (code === "0") {
        const r = await db.rpc("bz_mark_paid", { p_ref: ref, p_amount_kes: ck.total_kes, p_provider_ref: ck.provider_ref, p_is_test: env("BAZAAR_MPESA_ENV") !== "production" });
        return { status: STATUS_OUT[String(r.data)] ?? ck.status };
      }
      if (code !== null) { await db.rpc("bz_mark_failed", { p_ref: ref, p_reason: `mpesa:${code}` }); return { status: "failed" }; }
    }
  } catch { /* the provider doesn't know it yet: still waiting */ }
  return { status: ck.status };
}
