import { promises as fs } from "node:fs";
import path from "node:path";
import { UNIQUE, type Query, type Store, type Table, type Tables } from "./store";

type Data = { [K in Table]: Tables[K][] } & { counters: Record<string, number> };

const empty = (): Data => ({
  users: [], notes: [], unlocks: [], invites: [], blocks: [], wall: [], reports: [], counters: {},
});

/** Operations on the same file run one at a time, even across reloaded modules. */
const queues = ((globalThis as { __crushQueues?: Map<string, Promise<unknown>> }).__crushQueues ??= new Map());

function matches<T extends { createdAt: number }>(row: T, query: Query<T>): boolean {
  if (query.since !== undefined && row.createdAt < query.since) return false;
  return Object.entries(query.where ?? {}).every(([key, want]) => {
    const have = (row as Record<string, unknown>)[key];
    return Array.isArray(want) ? want.includes(have) : have === want;
  });
}

/** A whole-database JSON file. Fine for one computer; not for a hosted site. */
export class FileStore implements Store {
  constructor(private readonly file: string) {}

  private run<R>(work: (data: Data) => R, write: boolean): Promise<R> {
    const previous = queues.get(this.file) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const data = await this.read();
      const result = work(data);
      if (write) await this.write(data);
      return result;
    });
    queues.set(this.file, next);
    return next;
  }

  private async read(): Promise<Data> {
    try {
      return { ...empty(), ...(JSON.parse(await fs.readFile(this.file, "utf8")) as Partial<Data>) };
    } catch (error) {
      // A missing file is a fresh start. A damaged one must not be silently overwritten.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
      throw error;
    }
  }

  private async write(data: Data): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const draft = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(draft, JSON.stringify(data));
    await fs.rename(draft, this.file);
  }

  get<K extends Table>(table: K, id: string): Promise<Tables[K] | null> {
    return this.run((d) => (d[table] as Tables[K][]).find((r) => r.id === id) ?? null, false);
  }

  list<K extends Table>(table: K, query: Query<Tables[K]> = {}): Promise<Tables[K][]> {
    return this.run((d) => {
      const rows = (d[table] as Tables[K][]).filter((r) => matches(r, query));
      rows.sort((a, b) => (query.newestFirst ? b.createdAt - a.createdAt : a.createdAt - b.createdAt));
      return rows.slice(0, query.limit ?? rows.length);
    }, false);
  }

  count<K extends Table>(table: K, query: Query<Tables[K]> = {}): Promise<number> {
    return this.run((d) => (d[table] as Tables[K][]).filter((r) => matches(r, query)).length, false);
  }

  insert<K extends Table>(table: K, row: Tables[K]): Promise<boolean> {
    return this.run((d) => {
      const rows = d[table] as Tables[K][];
      const unique = ["id", ...(UNIQUE[table] ?? [])];
      const clash = rows.some((r) =>
        unique.some((c) => (r as unknown as Record<string, unknown>)[c] === (row as unknown as Record<string, unknown>)[c]),
      );
      if (clash) return false;
      rows.push(structuredClone(row));
      return true;
    }, true);
  }

  update<K extends Table>(table: K, id: string, patch: Partial<Tables[K]>): Promise<void> {
    return this.run((d) => {
      const row = (d[table] as Tables[K][]).find((r) => r.id === id);
      if (row) Object.assign(row, patch);
    }, true);
  }

  remove<K extends Table>(table: K, where: NonNullable<Query<Tables[K]>["where"]>): Promise<void> {
    return this.run((d) => {
      if (Object.keys(where).length === 0) throw new Error("remove needs a filter");
      const rows = d[table] as Tables[K][];
      (d as Record<string, unknown>)[table] = rows.filter((r) => !matches(r, { where }));
    }, true);
  }

  bump(id: string): Promise<number> {
    return this.run((d) => (d.counters[id] = (d.counters[id] ?? 0) + 1), true);
  }

  counters(ids: string[]): Promise<Record<string, number>> {
    return this.run((d) => Object.fromEntries(ids.map((id) => [id, d.counters[id] ?? 0])), false);
  }
}
