import { route } from "@/lib/server/cf";
import { json, requireDb } from "@/lib/server/http";
import { publicStore } from "@/lib/server/stores";

export const GET = route<{ username: string }>(async (_req, env, { username }) => {
  return json(await publicStore(requireDb(env), username), 200, { "Cache-Control": "public, max-age=15" });
});
