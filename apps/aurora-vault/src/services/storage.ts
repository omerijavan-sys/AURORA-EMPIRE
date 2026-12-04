/**
 * Data-layer abstraction for Aurora Vault.
 *
 * The UI only talks to `VaultRepository`. Two drivers ship:
 *   - LocalStorageRepository (default) — fully offline, browser localStorage.
 *   - SupabaseRepository — Supabase Postgres via the PostgREST HTTP API (no SDK needed).
 *
 * Switch with VITE_STORAGE_DRIVER=supabase plus VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
 * Schema + RLS policies live in supabase/schema.sql.
 */
import { DEFAULT_SETTINGS, type Goal, type Settings, type Transaction } from '../types';

export interface UpsertResult {
  inserted: Transaction[];
  duplicates: number;
}

export interface VaultRepository {
  readonly driver: 'local' | 'supabase';
  getTransactions(): Promise<Transaction[]>;
  /** Insert transactions, skipping any whose M-Pesa `code` already exists. */
  upsertTransactions(txs: Transaction[]): Promise<UpsertResult>;
  updateTransaction(tx: Transaction): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  clearTransactions(): Promise<void>;
  getGoals(): Promise<Goal[]>;
  saveGoal(goal: Goal): Promise<void>;
  deleteGoal(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
}

const byDateDesc = (a: Transaction, b: Transaction) => b.date.localeCompare(a.date);

/* ------------------------------------------------------------------ */
/* LocalStorage driver                                                 */
/* ------------------------------------------------------------------ */

const KEYS = {
  tx: 'aurora-vault:v1:transactions',
  goals: 'aurora-vault:v1:goals',
  settings: 'aurora-vault:v1:settings',
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    throw new Error(`Could not save to this device (storage full or blocked): ${(e as Error).message}`);
  }
}

export class LocalStorageRepository implements VaultRepository {
  readonly driver = 'local' as const;

  async getTransactions() {
    return read<Transaction[]>(KEYS.tx, []).sort(byDateDesc);
  }

  async upsertTransactions(txs: Transaction[]): Promise<UpsertResult> {
    const existing = read<Transaction[]>(KEYS.tx, []);
    const codes = new Set(existing.map((t) => t.code));
    const inserted = txs.filter((t) => {
      if (codes.has(t.code)) return false;
      codes.add(t.code);
      return true;
    });
    write(KEYS.tx, [...existing, ...inserted]);
    return { inserted, duplicates: txs.length - inserted.length };
  }

  async updateTransaction(tx: Transaction) {
    write(KEYS.tx, read<Transaction[]>(KEYS.tx, []).map((t) => (t.id === tx.id ? tx : t)));
  }

  async deleteTransaction(id: string) {
    write(KEYS.tx, read<Transaction[]>(KEYS.tx, []).filter((t) => t.id !== id));
  }

  async clearTransactions() {
    write(KEYS.tx, []);
  }

  async getGoals() {
    return read<Goal[]>(KEYS.goals, []);
  }

  async saveGoal(goal: Goal) {
    const goals = read<Goal[]>(KEYS.goals, []);
    const i = goals.findIndex((g) => g.id === goal.id);
    if (i >= 0) goals[i] = goal;
    else goals.push(goal);
    write(KEYS.goals, goals);
  }

  async deleteGoal(id: string) {
    write(KEYS.goals, read<Goal[]>(KEYS.goals, []).filter((g) => g.id !== id));
  }

  async getSettings() {
    return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(KEYS.settings, {}) };
  }

  async saveSettings(settings: Settings) {
    write(KEYS.settings, settings);
  }
}

/* ------------------------------------------------------------------ */
/* Supabase driver (PostgREST)                                         */
/* ------------------------------------------------------------------ */

interface TxRow {
  id: string;
  code: string;
  amount: number;
  cost: number;
  counterparty: string;
  phone: string | null;
  account: string | null;
  occurred_at: string;
  type: Transaction['type'];
  channel: Transaction['channel'];
  category: string;
  balance_after: number | null;
  raw: string | null;
  source: Transaction['source'];
  created_at: string;
}

interface GoalRow {
  id: string;
  name: string;
  target: number;
  saved: number;
  lock_until: string | null;
  color: Goal['color'];
  auto_save_percent: number;
  contributions: Goal['contributions'];
  created_at: string;
}

const toTxRow = (t: Transaction): TxRow => ({
  id: t.id, code: t.code, amount: t.amount, cost: t.cost, counterparty: t.counterparty,
  phone: t.phone ?? null, account: t.account ?? null, occurred_at: t.date, type: t.type,
  channel: t.channel, category: t.category, balance_after: t.balanceAfter ?? null,
  raw: t.raw ?? null, source: t.source, created_at: t.createdAt,
});

const fromTxRow = (r: TxRow): Transaction => ({
  id: r.id, code: r.code, amount: Number(r.amount), cost: Number(r.cost), counterparty: r.counterparty,
  phone: r.phone ?? undefined, account: r.account ?? undefined, date: r.occurred_at, type: r.type,
  channel: r.channel, category: r.category, balanceAfter: r.balance_after === null ? undefined : Number(r.balance_after),
  raw: r.raw ?? undefined, source: r.source, createdAt: r.created_at,
});

const toGoalRow = (g: Goal): GoalRow => ({
  id: g.id, name: g.name, target: g.target, saved: g.saved, lock_until: g.lockUntil, color: g.color,
  auto_save_percent: g.autoSavePercent, contributions: g.contributions, created_at: g.createdAt,
});

const fromGoalRow = (r: GoalRow): Goal => ({
  id: r.id, name: r.name, target: Number(r.target), saved: Number(r.saved), lockUntil: r.lock_until,
  color: r.color, autoSavePercent: Number(r.auto_save_percent), contributions: r.contributions ?? [], createdAt: r.created_at,
});

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  /** Return the signed-in user's JWT (e.g. from supabase-js auth). Falls back to the anon key. */
  getAccessToken?: () => Promise<string | null>;
}

export class SupabaseRepository implements VaultRepository {
  readonly driver = 'supabase' as const;
  constructor(private cfg: SupabaseConfig) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = (await this.cfg.getAccessToken?.()) ?? this.cfg.anonKey;
    const res = await fetch(`${this.cfg.url.replace(/\/$/, '')}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: this.cfg.anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async getTransactions() {
    const rows = await this.request<TxRow[]>('transactions?select=*&order=occurred_at.desc');
    return rows.map(fromTxRow);
  }

  async upsertTransactions(txs: Transaction[]): Promise<UpsertResult> {
    if (!txs.length) return { inserted: [], duplicates: 0 };
    const rows = await this.request<TxRow[]>('transactions?on_conflict=user_id,code', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(txs.map(toTxRow)),
    });
    const inserted = rows.map(fromTxRow);
    return { inserted, duplicates: txs.length - inserted.length };
  }

  async updateTransaction(tx: Transaction) {
    await this.request(`transactions?id=eq.${encodeURIComponent(tx.id)}`, { method: 'PATCH', body: JSON.stringify(toTxRow(tx)) });
  }

  async deleteTransaction(id: string) {
    await this.request(`transactions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async clearTransactions() {
    await this.request('transactions?id=not.is.null', { method: 'DELETE' });
  }

  async getGoals() {
    const rows = await this.request<GoalRow[]>('goals?select=*&order=created_at.asc');
    return rows.map(fromGoalRow);
  }

  async saveGoal(goal: Goal) {
    await this.request('goals?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(toGoalRow(goal)),
    });
  }

  async deleteGoal(id: string) {
    await this.request(`goals?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async getSettings() {
    const rows = await this.request<{ data: Partial<Settings> }[]>('settings?select=data&limit=1');
    return { ...DEFAULT_SETTINGS, ...(rows[0]?.data ?? {}) };
  }

  async saveSettings(settings: Settings) {
    await this.request('settings?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify({ data: settings }),
    });
  }
}

/* ------------------------------------------------------------------ */
/* Factory                                                             */
/* ------------------------------------------------------------------ */

let instance: VaultRepository | null = null;

export function getRepository(): VaultRepository {
  if (instance) return instance;
  const env = import.meta.env;
  if (env.VITE_STORAGE_DRIVER === 'supabase' && env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) {
    instance = new SupabaseRepository({ url: env.VITE_SUPABASE_URL, anonKey: env.VITE_SUPABASE_ANON_KEY });
  } else {
    instance = new LocalStorageRepository();
  }
  return instance;
}

/** Inject a custom repository (tests, or a supabase-js backed implementation with auth). */
export function setRepository(repo: VaultRepository): void {
  instance = repo;
}
