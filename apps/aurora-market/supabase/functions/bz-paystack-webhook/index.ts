// Paystack → Aurora Market. Trust nothing: HMAC-SHA512 signature, de-duplicate, then re-verify with Paystack's API.
import { admin, hmacSha512Hex, paystack, paystackKey, safeEqual } from "../_shared/bz.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const key = paystackKey();
  if (!key) return new Response("not configured", { status: 503 });
  const raw = new Uint8Array(await req.arrayBuffer());
  const sig = req.headers.get("x-paystack-signature") ?? "";
  if (!safeEqual(await hmacSha512Hex(key, raw), sig)) return new Response("bad signature", { status: 401 });

  let evt: { event?: string; data?: Record<string, any> };
  try { evt = JSON.parse(new TextDecoder().decode(raw)); } catch { return new Response("bad json", { status: 400 }); }
  const data = evt.data ?? {};
  const ref = String(data.reference ?? "");
  if (!ref.startsWith("BZ-")) return new Response("ignored"); // not an Aurora Market payment

  const db = admin();
  // idempotency: each Paystack event is processed once
  const { error: dup } = await db.from("bz_payment_events").insert({ provider: "paystack", event_key: `${evt.event}:${data.id}`, payload: evt });
  if (dup) return new Response("duplicate");

  let outcome = "ignored";
  if (evt.event === "charge.success") {
    const tx = await paystack(`/transaction/verify/${encodeURIComponent(ref)}`).catch(() => null); // second, independent check
    if (tx && tx.status === "success" && tx.currency === "KES" && tx.reference === ref) {
      const { data: r } = await db.rpc("bz_mark_paid", { p_ref: ref, p_amount_kes: Math.floor(tx.amount / 100), p_provider_ref: String(tx.id), p_is_test: tx.domain === "test" });
      outcome = String(r);
    } else outcome = "verify_failed";
  } else if (evt.event === "charge.failed") {
    await db.rpc("bz_mark_failed", { p_ref: ref, p_reason: "paystack:failed" }); outcome = "failed";
  }
  await db.from("bz_payment_events").update({ outcome }).eq("provider", "paystack").eq("event_key", `${evt.event}:${data.id}`);
  return new Response("ok");
});
