// A D1-compatible wrapper over node:sqlite, loaded with schema.sql, so the server code runs unchanged in tests.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { D1Database, D1PreparedStatement, D1Result } from "../lib/server/env.ts";

export function testDb(): D1Database & { raw: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const norm = (v: unknown) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);
  const stmt = (sql: string, args: unknown[] = []): D1PreparedStatement & { exec(): D1Result } => {
    const s = {
      bind: (...a: unknown[]) => stmt(sql, a),
      exec(): D1Result {
        const p = db.prepare(sql);
        const params = args.map(norm) as never[];
        if (/^\s*(SELECT|WITH)/i.test(sql) || /RETURNING/i.test(sql)) {
          const rows = p.all(...params).map((r) => ({ ...r }));
          return { results: rows, success: true, meta: { changes: rows.length } };
        }
        const r = p.run(...params);
        return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
      },
      async first<T>() {
        return ((s.exec().results[0] as T) ?? null) as T | null;
      },
      async all<T>() {
        return s.exec() as D1Result<T>;
      },
      async run() {
        return s.exec();
      },
    };
    return s;
  };
  return {
    raw: db,
    prepare: (sql: string) => stmt(sql),
    async batch(list: D1PreparedStatement[]) {
      db.exec("BEGIN");
      try {
        const out = list.map((s) => (s as unknown as { exec(): D1Result }).exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
