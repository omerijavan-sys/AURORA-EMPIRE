import { route } from "@/lib/server/cf";
import { bearer, json, requireDb } from "@/lib/server/http";
import { analytics } from "@/lib/server/insights";
import { authCreator } from "@/lib/server/stores";

export const GET = route(async (req, env) => {
  const db = requireDb(env);
  const c = await authCreator(db, bearer(req));
  const days = Number(new URL(req.url).searchParams.get("days") ?? "30");
  return json(await analytics(db, c, days));
});
