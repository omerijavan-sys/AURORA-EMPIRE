/**
 * Stands in for supabase-js in the astria-studio function tests: rpc() runs the real database functions on a local Postgres
 * (through psql, as the service role would), auth.getUser() reads test tokens ("user:<id>", "anon:<id>"), and storage is kept
 * in memory. Only what astria-studio uses is here.
 */
// deno-lint-ignore no-explicit-any
type Any = any;
export const objects = new Map<string, Map<string, number>>();   // bucket -> path -> size
export const users = new Map<string, { id: string; is_anonymous: boolean }>();

const DB = Deno.env.get("STUDIO_TEST_DB") ?? "astria_studio_fn_test";
const lit = (v: unknown): string => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `'{${v.map((x) => String(x).replace(/[{}",\\]/g, "")).join(",")}}'`;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return `'${s.replace(/'/g, "''")}'`;
};
export async function sql(q: string): Promise<string> {
  const p = new Deno.Command("psql", { args: ["-d", DB, "-v", "ON_ERROR_STOP=1", "-At", "-c", q], stdout: "piped", stderr: "piped" });
  const r = await p.output();
  const err = new TextDecoder().decode(r.stderr).trim();
  if (r.code !== 0) throw new Error(err);
  return new TextDecoder().decode(r.stdout).trim();
}

class Query {
  private filters: string[] = []; private orders: string[] = [];
  constructor(private table: string, private cols = "*") {}
  select(cols: string) { this.cols = cols; return this; }
  eq(col: string, v: unknown) { this.filters.push(`${col} = ${lit(v)}`); return this; }
  order(col: string) { this.orders.push(col); return this; }
  private text() {
    return `select coalesce(json_agg(row_to_json(x)), '[]') from (select ${this.cols} from public.${this.table}${this.filters.length ? ` where ${this.filters.join(" and ")}` : ""}${this.orders.length ? ` order by ${this.orders.join(", ")}` : ""}) x`;
  }
  async maybeSingle(): Promise<{ data: Any; error: null }> { const rows = JSON.parse(await sql(this.text())); return { data: rows[0] ?? null, error: null }; }
  then<T>(ok: (v: { data: Any[]; error: null }) => T, no?: (e: unknown) => T) { return sql(this.text()).then((s) => ok({ data: JSON.parse(s), error: null }), no); }
}

class Bucket {
  constructor(private name: string) {}
  private get m() { let b = objects.get(this.name); if (!b) { b = new Map(); objects.set(this.name, b); } return b; }
  createSignedUrls(paths: string[], _seconds?: number): Promise<{ data: { path: string; signedUrl: string }[] | null; error: Any }> { return Promise.resolve({ data: paths.filter((p) => this.m.has(p)).map((p) => ({ path: p, signedUrl: `https://signed.test/${this.name}/${p}` })), error: null }); }
  createSignedUploadUrl(path: string): Promise<{ data: Any; error: Any }> { return Promise.resolve({ data: { path, token: `tok-${path}`, signedUrl: `https://upload.test/${path}` }, error: null }); }
  list(prefix: string, o: { limit: number; offset: number }): Promise<{ data: { name: string; id: string }[] | null; error: Any }> {
    const names = [...this.m.keys()].filter((p) => p.startsWith(`${prefix}/`)).map((p) => p.slice(prefix.length + 1)).filter((n) => !n.includes("/")).sort();
    return Promise.resolve({ data: names.slice(o.offset, o.offset + o.limit).map((n) => ({ name: n, id: `id-${n}` })), error: null });
  }
  copy(from: string, to: string): Promise<{ data: Any; error: Any }> { if (!this.m.has(from)) return Promise.resolve({ data: null, error: { message: "not found" } }); this.m.set(to, this.m.get(from)!); return Promise.resolve({ data: {}, error: null }); }
  remove(paths: string[]): Promise<{ data: Any; error: Any }> { for (const p of paths) this.m.delete(p); return Promise.resolve({ data: [], error: null }); }
}

export function createClient(_url: string, _key: string, _opts?: unknown) {
  return {
    auth: {
      getUser(token: string) {
        // a test JWT (not signed): its sub and is_anonymous claims
        if (token.split(".").length === 3) {
          try {
            const c = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
            if (typeof c.sub === "string") return Promise.resolve({ data: { user: { id: c.sub, is_anonymous: c.is_anonymous === true } }, error: null });
          } catch { /* not one */ }
        }
        const [kind, id] = token.split(":");
        if ((kind === "user" || kind === "anon") && id) return Promise.resolve({ data: { user: { id, is_anonymous: kind === "anon" } }, error: null });
        return Promise.resolve({ data: { user: null }, error: { message: "bad token" } });
      },
    },
    async rpc(fn: string, args: Record<string, unknown>): Promise<{ data: Any; error: { message: string } | null }> {
      try {
        const out = await sql(`select public.${fn}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ")})`);
        return { data: out ? JSON.parse(out) : null, error: null };
      } catch (e) { return { data: null, error: { message: String((e as Error).message) } }; }
    },
    from(table: string) { return new Query(table); },
    storage: { from(b: string) { return new Bucket(b); } },
  };
}
export type SupabaseClient = ReturnType<typeof createClient>;
