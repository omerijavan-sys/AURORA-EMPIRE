import { orderView } from "@/lib/server/checkout";
import { route } from "@/lib/server/cf";
import { json, origin, requireDb } from "@/lib/server/http";

export const GET = route<{ reference: string }>(async (req, env, { reference }) => {
  const key = new URL(req.url).searchParams.get("k");
  return json(await orderView(env, requireDb(env), reference, key, origin(req, env)));
});
