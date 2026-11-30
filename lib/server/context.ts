/** Builds the service context and handles HTTP details for the API routes. */
import "server-only";
import { timingSafeEqual } from "node:crypto";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { seasonStart } from "../drops";
import { FileStore } from "./file-store";
import { AppError, sha256, type Caller, type Context } from "./service";
import { SupabaseStore } from "./supabase-store";
import type { Store } from "./store";

function makeStore(): Store {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return new SupabaseStore(url, key);
  // Hosted functions have no lasting disk. Refusing is better than losing people's notes.
  if (process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    throw new AppError(503, "no_storage", "Storage isn't set up yet. Add the Supabase keys to this site (see DONE.md).");
  }
  return new FileStore(process.env.CRUSH_DATA_FILE || path.join(process.cwd(), ".data", "crush.json"));
}

export function context(): Context {
  return {
    store: makeStore(),
    now: Date.now,
    seasonStart: seasonStart(),
    wallAutoApprove: process.env.WALL_AUTO_APPROVE === "true",
  };
}

function caller(request: NextRequest): Caller {
  const h = request.headers;
  const ip =
    h.get("x-nf-client-connection-ip") ||
    h.get("x-real-ip") ||
    h.get("x-forwarded-for")?.split(",")[0].trim() ||
    "local";
  const salt = process.env.IP_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "aurora-crush-local";
  return {
    ipHash: sha256(`${salt}|${ip}`).slice(0, 24),
    print: sha256(`${salt}|${ip}|${h.get("user-agent") ?? ""}`).slice(0, 24),
  };
}

export interface Call {
  ctx: Context;
  caller: Caller;
  /** The owner's private key from the Authorization header. */
  key: string | null;
  body: Record<string, unknown>;
  request: NextRequest;
}

/** Runs a handler and turns problems into clear JSON answers. */
export async function handle(request: NextRequest, work: (call: Call) => Promise<unknown>): Promise<NextResponse> {
  try {
    let body: Record<string, unknown> = {};
    if (request.method !== "GET" && request.method !== "HEAD") {
      // Requiring JSON stops other websites from posting with a plain form.
      if (!request.headers.get("content-type")?.includes("application/json")) {
        throw new AppError(415, "format", "Send JSON.");
      }
      const text = await request.text();
      if (text.length > 4_000) throw new AppError(413, "too_big", "That's too big.");
      try {
        const parsed: unknown = JSON.parse(text || "{}");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
      } catch {
        throw new AppError(400, "format", "Send JSON.");
      }
    }
    const key = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{20,100})$/)?.[1] ?? null;
    const result = await work({ ctx: context(), caller: caller(request), key, body, request });
    return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.code, message: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "server", message: "Something broke on our side. Try again." }, { status: 500 });
  }
}

export function requireAdmin(request: NextRequest): void {
  const expected = process.env.ADMIN_KEY ?? "";
  if (expected.length < 12) {
    throw new AppError(503, "admin_off", "Review is off. Set ADMIN_KEY (12 characters or more) and restart.");
  }
  const given = request.headers.get("x-admin-key") ?? "";
  if (!timingSafeEqual(Buffer.from(sha256(given)), Buffer.from(sha256(expected)))) {
    throw new AppError(401, "admin", "Wrong review key.");
  }
}
