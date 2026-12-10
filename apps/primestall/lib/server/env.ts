// What the Worker gets from wrangler.toml: bindings, [vars] and secrets. Minimal D1/R2 types so the server code
// (and the Node tests) don't need @cloudflare/workers-types.

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: { changes?: number; last_row_id?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}

export interface R2ObjectBody {
  body: ReadableStream;
  size: number;
  httpMetadata?: { contentType?: string };
}
export interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
  put(key: string, value: ReadableStream | ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
}

export interface Env {
  DB?: D1Database;
  FILES?: R2Bucket; // optional: lets creators upload files instead of pasting a private link
  PAYSTACK_SECRET_KEY?: string; // secret; unset = mock payments
  DOWNLOAD_SECRET?: string; // secret; signs download links (falls back to a key derived from PAYSTACK_SECRET_KEY)
  RATE_SALT?: string; // secret; hashes client IPs for rate limits
  PLATFORM_FEE_BPS?: string; // var; 500 = 5%
  PAYSTACK_FEE_BEARER?: string; // var; "subaccount" (creator pays Paystack's fee) or "account" (platform pays)
  PAYSTACK_API_BASE?: string; // var; only for tests / a local mock server
  PUBLIC_BASE_URL?: string; // var; e.g. https://primestall.example.workers.dev (callback links). Defaults to the request origin.
}

export type PaystackMode = "live" | "test" | "mock";

export function paystackMode(env: Env): PaystackMode {
  const k = env.PAYSTACK_SECRET_KEY?.trim();
  if (!k) return "mock";
  return k.startsWith("sk_live_") ? "live" : "test";
}

export function feeBps(env: Env): number {
  const n = Number(env.PLATFORM_FEE_BPS ?? "500");
  return Number.isInteger(n) && n >= 0 && n <= 5_000 ? n : 500;
}
