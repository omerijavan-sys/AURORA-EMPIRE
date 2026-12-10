import { route } from "@/lib/server/cf";
import { bearer, json, readJson, requireDb } from "@/lib/server/http";
import { createAffiliate, listAffiliates, setAffiliateActive } from "@/lib/server/insights";
import { authCreator } from "@/lib/server/stores";

export const GET = route(async (req, env) => {
  const db = requireDb(env);
  return json(await listAffiliates(db, await authCreator(db, bearer(req))));
});

export const POST = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  return json(await createAffiliate(env, db, c, (await readJson(req)) as Record<string, unknown>), 201);
});

export const PATCH = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  const body = (await readJson(req)) as { id?: unknown; active?: unknown };
  await setAffiliateActive(db, c, body.id, body.active === true);
  return json({ ok: true });
});
