import { route } from "@/lib/server/cf";
import { bearer, json, requireDb } from "@/lib/server/http";
import { listOrders } from "@/lib/server/insights";
import { authCreator } from "@/lib/server/stores";

export const GET = route(async (req, env) => {
  const db = requireDb(env);
  return json(await listOrders(db, await authCreator(db, bearer(req))));
});
