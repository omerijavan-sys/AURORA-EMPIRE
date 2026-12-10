import { handlePaystackWebhook } from "@/lib/server/checkout";
import { route } from "@/lib/server/cf";
import { json, requireDb } from "@/lib/server/http";

/**
 * Paystack → us. The signature is checked over the raw body (HMAC-SHA512 with the secret key) before anything else,
 * and the payment is then re-verified with Paystack's API against the stored order. See lib/server/checkout.ts.
 */
export const POST = route(async (req, env) => {
  const raw = await req.text();
  if (raw.length > 200_000) return json({ error: "Too large." }, 413);
  const [status, body] = await handlePaystackWebhook(env, requireDb(env), raw, req.headers.get("x-paystack-signature"));
  return json(body, status);
});
