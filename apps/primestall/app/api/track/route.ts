import { route } from "@/lib/server/cf";
import { json, rateLimit, readJson, requireDb } from "@/lib/server/http";
import { creatorByUsername, track } from "@/lib/server/stores";

export const POST = route(async (req, env) => {
  const db = requireDb(env);
  await rateLimit(db, env, req, "track", 600);
  const b = (await readJson(req, 4_000)) as { username?: unknown; kind?: unknown; productId?: unknown; ref?: unknown };
  await track(db, await creatorByUsername(db, b.username), b.kind, b.productId, b.ref);
  return json({ ok: true });
});
