// Minimal Cloudflare Pages Functions / D1 types, so the functions type-check without extra dependencies.

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta?: { changes?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  DB?: D1Database;
  /** Optional secret mixed into hashed client IPs for rate limiting. */
  RATE_SALT?: string;
  /** Max apps published per IP per hour (default 20). */
  PUBLISH_LIMIT_PER_HOUR?: string;
}

export interface EventContext<P extends string = string> {
  request: Request;
  env: Env;
  params: Record<P, string | string[]>;
}

export type PagesFunction<P extends string = string> = (context: EventContext<P>) => Response | Promise<Response>;
