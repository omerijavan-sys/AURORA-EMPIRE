import { route } from "@/lib/server/cf";
import { feeBps, paystackMode } from "@/lib/server/env";
import { json } from "@/lib/server/http";
import type { Health } from "@/lib/types";

export const GET = route(async (_req, env) => {
  let db = false;
  if (env.DB) {
    try {
      await env.DB.prepare("SELECT 1 FROM creators LIMIT 1").first();
      db = true;
    } catch {
      db = false; // bound but schema.sql not applied yet
    }
  }
  const body: Health = { ok: true, db, paystack: paystackMode(env), feeBps: feeBps(env), files: !!env.FILES };
  return json(body);
});
