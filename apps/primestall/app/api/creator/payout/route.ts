import { route } from "@/lib/server/cf";
import { bearer, json, rateLimit, readJson, requireDb } from "@/lib/server/http";
import { setupPayout } from "@/lib/server/insights";
import { authCreator } from "@/lib/server/stores";

export const POST = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  await rateLimit(db, env, req, "payout", 10);
  return json(await setupPayout(env, db, c, (await readJson(req)) as Record<string, unknown>));
});
