/**
 * Supabase through its REST API. Server only: it uses the secret key, which
 * bypasses row level security. Run supabase/schema.sql once before using it.
 */
import type { Query, Store, Table, Tables } from "./store";

const PREFIX = "crush_";

const toColumn = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toKey = (column: string) => column.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

const toRow = (value: object) => Object.fromEntries(Object.entries(value).map(([k, v]) => [toColumn(k), v]));
const fromRow = <T>(row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [toKey(k), v])) as T;

/** Quotes a value for a PostgREST `in.(...)` list. */
const quote = (value: unknown) => `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function filters(query: Query<never> | Query<Record<string, unknown>>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, want] of Object.entries(query.where ?? {})) {
    const column = toColumn(key);
    if (Array.isArray(want)) params.append(column, `in.(${want.map(quote).join(",")})`);
    else if (want === null) params.append(column, "is.null");
    else params.append(column, `eq.${want}`);
  }
  if (query.since !== undefined) params.append("created_at", `gte.${query.since}`);
  return params;
}

export class SupabaseStore implements Store {
  private readonly base: string;

  constructor(
    url: string,
    private readonly key: string,
  ) {
    this.base = `${url.replace(/\/+$/, "")}/rest/v1`;
  }

  private async call(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
    // New "sb_secret_" keys go in the apikey header only. Older JWT keys go in both.
    const auth: Record<string, string> = this.key.startsWith("sb_")
      ? { apikey: this.key }
      : { apikey: this.key, Authorization: `Bearer ${this.key}` };
    const response = await fetch(`${this.base}/${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...auth, ...init.headers },
      cache: "no-store",
    });
    if (!response.ok && response.status !== 409) {
      throw new Error(`Database request failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
    }
    return response;
  }

  async get<K extends Table>(table: K, id: string): Promise<Tables[K] | null> {
    const params = new URLSearchParams({ id: `eq.${id}`, limit: "1" });
    const rows = (await (await this.call(`${PREFIX}${table}?${params}`)).json()) as Record<string, unknown>[];
    return rows[0] ? fromRow<Tables[K]>(rows[0]) : null;
  }

  async list<K extends Table>(table: K, query: Query<Tables[K]> = {}): Promise<Tables[K][]> {
    const params = filters(query as Query<Record<string, unknown>>);
    params.append("order", `created_at.${query.newestFirst ? "desc" : "asc"},id.asc`);
    if (query.limit !== undefined) params.append("limit", String(query.limit));
    const rows = (await (await this.call(`${PREFIX}${table}?${params}`)).json()) as Record<string, unknown>[];
    return rows.map((r) => fromRow<Tables[K]>(r));
  }

  async count<K extends Table>(table: K, query: Query<Tables[K]> = {}): Promise<number> {
    const params = filters(query as Query<Record<string, unknown>>);
    params.append("select", "id");
    const response = await this.call(`${PREFIX}${table}?${params}`, {
      method: "HEAD",
      headers: { Prefer: "count=exact", Range: "0-0", "Range-Unit": "items" },
    });
    const total = response.headers.get("content-range")?.split("/")[1];
    if (total === undefined || total === "*") throw new Error("Database did not return a count.");
    return Number(total);
  }

  async insert<K extends Table>(table: K, row: Tables[K]): Promise<boolean> {
    const response = await this.call(`${PREFIX}${table}`, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(toRow(row)),
    });
    if (response.status !== 409) return true;
    const problem = (await response.json().catch(() => ({}))) as { code?: string };
    if (problem.code === "23505") return false; // unique violation
    throw new Error(`Database refused a row (${problem.code ?? "unknown"}).`);
  }

  async update<K extends Table>(table: K, id: string, patch: Partial<Tables[K]>): Promise<void> {
    const params = new URLSearchParams({ id: `eq.${id}` });
    await this.call(`${PREFIX}${table}?${params}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(toRow(patch)),
    });
  }

  async remove<K extends Table>(table: K, where: NonNullable<Query<Tables[K]>["where"]>): Promise<void> {
    const params = filters({ where } as Query<Record<string, unknown>>);
    if (![...params.keys()].length) throw new Error("remove needs a filter");
    await this.call(`${PREFIX}${table}?${params}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  }

  async bump(id: string): Promise<number> {
    const response = await this.call("rpc/crush_bump", { method: "POST", body: JSON.stringify({ p_id: id }) });
    return Number(await response.json());
  }

  async counters(ids: string[]): Promise<Record<string, number>> {
    const result: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
    if (!ids.length) return result;
    const params = new URLSearchParams({ id: `in.(${ids.map(quote).join(",")})` });
    const rows = (await (await this.call(`${PREFIX}counters?${params}`)).json()) as { id: string; n: number }[];
    for (const row of rows) result[row.id] = Number(row.n);
    return result;
  }
}
