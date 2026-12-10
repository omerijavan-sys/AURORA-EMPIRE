import { completeMockPayment } from "@/lib/server/checkout";
import { route } from "@/lib/server/cf";
import { json, readJson, requireDb } from "@/lib/server/http";

/** Mock mode only (no PAYSTACK_SECRET_KEY): simulates a successful payment. */
export const POST = route(async (req, env) => {
  const db = requireDb(env);
  const b = (await readJson(req, 2_000)) as { reference?: unknown; key?: unknown };
  await completeMockPayment(env, db, b.reference, b.key);
  return json({ ok: true });
});
