// Response helpers and per-IP rate limits shared by the API routes.

import { InputError } from "../validate.ts";
import { sha256Hex } from "./crypto.ts";
import type { D1Database, Env } from "./env.ts";
import { PaystackError } from "./paystack.ts";

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, message: string, code = "error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...extra },
  });
}

export function fail(err: unknown): Response {
  if (err instanceof HttpError) return json({ error: err.message, code: err.code }, err.status);
  if (err instanceof InputError) return json({ error: err.message, code: "invalid" }, 400);
  if (err instanceof PaystackError) {
    console.error("paystack", err.status, err.message);
    return json({ error: `Payment provider said: ${err.message}`, code: "paystack" }, 502);
  }
  console.error(err);
  return json({ error: "Something went wrong. Please try again.", code: "server" }, 500);
}

export function requireDb(env: Env): D1Database {
  if (!env.DB) throw new HttpError(503, "This deployment has no database yet, so the app runs in local demo mode.", "no_db");
  return env.DB;
}

export async function readJson(req: Request, maxBytes = 256_000): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "Request too large.");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Expected JSON.");
  }
}

export function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S{10,200})$/.exec(h);
  return m ? m[1] : null;
}

export function origin(req: Request, env: Env): string {
  const configured = env.PUBLIC_BASE_URL?.trim().replace(/\/$/, "");
  if (configured && /^https?:\/\//.test(configured)) return configured;
  return new URL(req.url).origin;
}

/** Fixed one-hour windows. Throws 429 past `limit`. */
export async function rateLimit(db: D1Database, env: Env, req: Request, bucket: string, limit: number): Promise<void> {
  const window = Math.floor(Date.now() / 3_600_000);
  const ipHash = (await sha256Hex((env.RATE_SALT ?? "primestall") + "|" + clientIp(req))).slice(0, 32);
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (ip_hash, bucket, window, count) VALUES (?, ?, ?, 1)
       ON CONFLICT (ip_hash, bucket, window) DO UPDATE SET count = count + 1 RETURNING count`,
    )
    .bind(ipHash, bucket, window)
    .first<{ count: number }>();
  if ((row?.count ?? 1) > limit) throw new HttpError(429, "Too many requests. Try again in a while.", "rate_limited");
  if (Math.random() < 0.01) await db.prepare("DELETE FROM rate_limits WHERE window < ?").bind(window - 2).run();
}
