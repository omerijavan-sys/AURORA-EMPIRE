/**
 * Paystack's webhook for Aurora AI payments (references starting aai_). Paystack sends one webhook address per account,
 * Primegram X's paystack-webhook, which passes Aurora AI's events on here unchanged, with Paystack's signature.
 * The signature is checked again here, and a payment is granted only after asking Paystack about it (settle).
 * Deploy with verify_jwt = false (Paystack has no Supabase session). Needs PAYSTACK_SECRET_KEY (already set).
 */
import { REF, service, settle, signatureOk } from "../_shared/aurora-ai-pay.ts";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const raw = await req.text();
  if (raw.length > 200_000) return json({ error: "Too big" }, 413);
  if (!(await signatureOk(raw, req.headers.get("x-paystack-signature")))) return json({ error: "Invalid signature" }, 401);
  let event: { event?: string; data?: { reference?: string; gateway_response?: string } };
  try { event = JSON.parse(raw); } catch { return json({ error: "Bad body" }, 400); }
  const reference = String(event.data?.reference ?? "");
  if (!REF.test(reference)) return json({ received: true, ignored: true });
  const admin = service();
  try {
    let result: unknown = null;
    if (event.event === "charge.success") result = await settle(admin, reference);
    else if (event.event === "charge.failed") {
      const { data } = await admin.rpc("_ai_payment_failed", { p_reference: reference, p_note: String(event.data?.gateway_response ?? "Failed").slice(0, 200) });
      result = data;
    }
    // plans whose 30 days are up go back to Free, and unfinished payments are closed (best effort)
    try { await admin.rpc("ai_credits_maintenance"); } catch { /* next time */ }
    return json({ received: true, result });
  } catch (e) {
    // a database or Paystack hiccup: answer 500 so Paystack sends it again later
    console.error("aurora-ai-paystack-webhook", reference, e instanceof Error ? e.message : e);
    return json({ error: "Try again" }, 500);
  }
});
