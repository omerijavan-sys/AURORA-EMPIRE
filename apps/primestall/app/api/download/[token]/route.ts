import { download } from "@/lib/server/checkout";
import { route } from "@/lib/server/cf";
import { requireDb } from "@/lib/server/http";

export const GET = route<{ token: string }>(async (_req, env, { token }) => download(env, requireDb(env), token));
