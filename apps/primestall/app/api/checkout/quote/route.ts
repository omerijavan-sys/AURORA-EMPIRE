import { quote } from "@/lib/server/checkout";
import { route } from "@/lib/server/cf";
import { json, rateLimit, readJson, requireDb } from "@/lib/server/http";
import type { CheckoutRequest } from "@/lib/types";

export const POST = route(async (req, env) => {
  const db = requireDb(env);
  await rateLimit(db, env, req, "quote", 300);
  return json(await quote(db, env, (await readJson(req, 4_000)) as Partial<CheckoutRequest>));
});
