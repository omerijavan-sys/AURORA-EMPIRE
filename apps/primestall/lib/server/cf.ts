// The only file that touches `cloudflare:workers`; everything else takes `env` as a parameter (and runs in Node tests).
import { env as cfEnv } from "cloudflare:workers";
import type { Env } from "./env.ts";
import { fail } from "./http.ts";

export function getEnv(): Env {
  return cfEnv as unknown as Env;
}

type Ctx<P> = { params: Promise<P> };

/** Wraps a route handler: passes env, turns thrown errors into JSON responses. */
export function route<P = Record<string, string>>(fn: (req: Request, env: Env, params: P) => Promise<Response>) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    try {
      return await fn(req, getEnv(), await ctx.params);
    } catch (e) {
      return fail(e);
    }
  };
}
