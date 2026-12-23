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
async function signatureOk(raw, signature) {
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

// backend/functions/aurora-ai-paystack-webhook/index.ts
var json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const raw = await req.text();
  if (raw.length > 2e5) return json({ error: "Too big" }, 413);
  if (!await signatureOk(raw, req.headers.get("x-paystack-signature"))) return json({ error: "Invalid signature" }, 401);
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "Bad body" }, 400);
  }
  const reference = String(event.data?.reference ?? "");
  if (!REF.test(reference)) return json({ received: true, ignored: true });
  const admin = service();
  try {
    let result = null;
    if (event.event === "charge.success") result = await settle(admin, reference);
    else if (event.event === "charge.failed") {
      const { data } = await admin.rpc("_ai_payment_failed", { p_reference: reference, p_note: String(event.data?.gateway_response ?? "Failed").slice(0, 200) });
      result = data;
    }
    try {
      await admin.rpc("ai_credits_maintenance");
    } catch {
    }
    return json({ received: true, result });
  } catch (e) {
    console.error("aurora-ai-paystack-webhook", reference, e instanceof Error ? e.message : e);
    return json({ error: "Try again" }, 500);
  }
});
