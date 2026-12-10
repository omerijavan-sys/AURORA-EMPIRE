import type { Env } from "./types.ts";

/** Copies of SnapDoc on the AURORA EMPIRE site may sync through this deployment. Records are end-to-end encrypted. */
const DEFAULT_ORIGINS = ["https://auroraprime.co.ke", "https://www.auroraprime.co.ke", "https://aurora-empire.vercel.app"];

export function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const extra = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [...DEFAULT_ORIGINS, ...extra].includes(origin) ? origin : null;
}

export async function withCors(request: Request, env: Env, res: Response | Promise<Response>): Promise<Response> {
  const r = await res;
  const origin = allowedOrigin(request, env);
  if (!origin) return r;
  const out = new Response(r.body, r);
  out.headers.set("access-control-allow-origin", origin);
  out.headers.set("vary", "origin");
  return out;
}

export function preflight(request: Request, env: Env): Response {
  const origin = allowedOrigin(request, env);
  if (!origin) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
      vary: "origin",
    },
  });
}
