// A stand-in for supabase-js, for testing aurora-ws-sandbox and aurora-ws-browser: one signed-in person, a plan check
// that answers from FAKE.access, and in-memory tables with the few query steps the functions use.
// deno-lint-ignore-file no-explicit-any
export const FAKE = { access: { ok: true } as Record<string, unknown>, tables: {} as Record<string, any[]>, user: { id: "11111111-1111-1111-1111-111111111111" } };

type Filter = (r: any) => boolean;
class Query {
  private filters: Filter[] = []; private op: "select" | "upsert" | "update" | "delete" = "select"; private payload: any = null;
  private countHead = false; private single = false;
  constructor(private table: string, private conflict: string[] = []) {}
  private rows() { return (FAKE.tables[this.table] ??= []); }
  select(_cols = "*", o?: { count?: string; head?: boolean }) { if (o?.head) this.countHead = true; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
  not(c: string, _op: string, _v: null) { this.filters.push((r) => r[c] !== null && r[c] !== undefined); return this; }
  maybeSingle() { this.single = true; return this; }
  upsert(obj: any, o?: { onConflict?: string }) { this.op = "upsert"; this.payload = obj; this.conflict = (o?.onConflict ?? "user_id").split(","); return this; }
  update(obj: any) { this.op = "update"; this.payload = obj; return this; }
  delete() { this.op = "delete"; return this; }
  private run(): { data: any; error: any; count?: number } {
    const rows = this.rows();
    const hit = rows.filter((r) => this.filters.every((f) => f(r)));
    switch (this.op) {
      case "select": return this.countHead ? { data: null, error: null, count: hit.length } : { data: this.single ? structuredClone(hit[0] ?? null) : structuredClone(hit), error: null };
      case "upsert": {
        const i = rows.findIndex((r) => this.conflict.every((k) => r[k] === this.payload[k]));
        if (i >= 0) rows[i] = { ...rows[i], ...structuredClone(this.payload) }; else rows.push(structuredClone(this.payload));
        return { data: null, error: null };
      }
      case "update": for (const r of hit) Object.assign(r, structuredClone(this.payload)); return { data: null, error: null };
      case "delete": FAKE.tables[this.table] = rows.filter((r) => !hit.includes(r)); return { data: null, error: null };
    }
  }
  then(ok: (v: any) => unknown, no?: (e: unknown) => unknown) { try { return Promise.resolve(this.run()).then(ok, no); } catch (e) { return Promise.reject(e).then(ok, no); } }
}
export type SupabaseClient = ReturnType<typeof createClient>;
export function createClient(_url: string, _key: string, _o?: unknown) {
  return {
    auth: { getUser: async (t: string) => ({ data: { user: t === "good.jwt.token" ? FAKE.user : null }, error: t === "good.jwt.token" ? null : { message: "bad" } }) },
    rpc: async (fn: string, _args: unknown) => fn === "_ai_studio_access" ? { data: FAKE.access, error: null } : { data: null, error: { message: `no ${fn}` } },
    from: (t: string) => new Query(t),
  };
}
