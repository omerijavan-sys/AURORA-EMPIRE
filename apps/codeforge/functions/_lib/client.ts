import type { ClientInfo } from "./api.ts";
import type { Env } from "./types.ts";

export function clientInfo(request: Request, env: Env): ClientInfo {
  return { ip: request.headers.get("cf-connecting-ip") ?? "unknown", salt: env.RATE_SALT, limitPerHour: Number(env.PUBLISH_LIMIT_PER_HOUR) || 20 };
}
