/** Local-first order book. Swap for SupabaseOrderStore (src/lib/supabase.ts) to sync across devices. */
import type { Order } from '../types';
import { generateKey, type StoredKey, sellerIdOf } from './crypto';

export interface OrderStore {
  list(): Promise<Order[]>;
  add(order: Order): Promise<boolean>;
  remove(ref: string): Promise<void>;
  clear(): Promise<void>;
}

const K = { orders: 'primepass:v1:orders', key: 'primepass:v1:key', seller: 'primepass:v1:seller', items: 'primepass:v1:items', base: 'primepass:v1:base' } as const;

export function load<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { throw new Error('Could not save on this device (storage full or blocked).'); }
}
export const STORAGE = K;

export class LocalOrderStore implements OrderStore {
  async list() { return load<Order[]>(K.orders, []).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async add(order: Order) {
    const all = load<Order[]>(K.orders, []);
    if (all.some((o) => o.ref === order.ref)) return false;
    save(K.orders, [...all, order]);
    return true;
  }
  async remove(ref: string) { save(K.orders, load<Order[]>(K.orders, []).filter((o) => o.ref !== ref)); }
  async clear() { save(K.orders, []); }
}

let store: OrderStore = new LocalOrderStore();
export const getOrderStore = () => store;
export const setOrderStore = (s: OrderStore) => { store = s; };

/** The seller's signing key lives only in this browser. Back it up from the Account tab. */
export async function getOrCreateKey(): Promise<{ key: StoredKey; id: string; created: boolean }> {
  let key = load<StoredKey | null>(K.key, null);
  let created = false;
  if (!key) { key = await generateKey(); save(K.key, key); created = true; }
  return { key, id: await sellerIdOf(key.pub), created };
}
