import type { ClientInfo } from "./api.ts";
import type { Env } from "./types.ts";

export function clientInfo(request: Request, env: Env, bucket: "share" | "sync"): ClientInfo {
  const limit = bucket === "share" ? Number(env.SHARE_LIMIT_PER_HOUR) || 20 : Number(env.SYNC_LIMIT_PER_HOUR) || 600;
  return { ip: request.headers.get("cf-connecting-ip") ?? "unknown", salt: env.RATE_SALT, limitPerHour: limit };
}
