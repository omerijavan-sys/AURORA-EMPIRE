import { route } from "@/lib/server/cf";
import { json, rateLimit, readJson, requireDb } from "@/lib/server/http";
import { createCreator } from "@/lib/server/stores";

/** Claim a username. Returns the creator key once; only its hash is stored. */
export const POST = route(async (req, env) => {
  const db = requireDb(env);
  await rateLimit(db, env, req, "signup", 10);
  const body = (await readJson(req)) as { username?: unknown; displayName?: unknown };
  return json(await createCreator(db, body.username, body.displayName), 201);
});
