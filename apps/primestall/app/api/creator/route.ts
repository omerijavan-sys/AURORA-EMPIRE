import { route } from "@/lib/server/cf";
import { bearer, json, readJson, requireDb } from "@/lib/server/http";
import { authCreator, creatorStore, saveStore } from "@/lib/server/stores";

export const GET = route(async (req, env) => {
  const db = requireDb(env);
  return json(await creatorStore(db, await authCreator(db, bearer(req))));
});

export const PUT = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  return json(await saveStore(db, c, await readJson(req, 400_000)));
});
