import { initializeCheckout } from "@/lib/server/checkout";
import { route } from "@/lib/server/cf";
import { json, origin, rateLimit, readJson, requireDb } from "@/lib/server/http";
import type { CheckoutRequest } from "@/lib/types";

/** Prices the order from D1, stores it as pending, then starts Paystack (hosted page or M-Pesa STK push) or mock mode. */
export const POST = route(async (req, env) => {
  const db = requireDb(env);
  await rateLimit(db, env, req, "checkout", 30);
  const body = (await readJson(req, 4_000)) as Partial<CheckoutRequest>;
  return json(await initializeCheckout(env, db, body, origin(req, env)), 201);
});
