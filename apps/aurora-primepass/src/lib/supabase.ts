/**
 * Optional Supabase persistence. PrimePass works with no database at all (links carry everything);
 * add Supabase when sellers need orders that sync across devices, or buyer receipts that a seller can see.
 *
 * Run SCHEMA_SQL once in the Supabase SQL editor, then:
 *   import { SupabaseOrderStore } from './lib/supabase'; setOrderStore(new SupabaseOrderStore({...}))
 *
 * SECURITY MODEL
 *  - sellers  : one row per signing key (seller_id = fingerprint). Owned by the signed-in auth user.
 *  - orders   : the browser must NOT be trusted to say "paid". Real orders are inserted by your payment
 *               server (service role) from the Daraja/Paystack callbacks. The anon role can only READ the
 *               orders of sellers it owns, and may insert rows with status 'test' for demos.
 */
import type { Order } from '../types';
import type { OrderStore } from './orders';

export const SCHEMA_SQL = /* sql */ `
create table if not exists public.sellers (
  seller_id    text primary key,                       -- PP-XXXX-XXXX-XXXX (fingerprint of the public key)
  owner        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  handle       text,
  public_key   jsonb not null,                         -- { "x": "...", "y": "..." } (ECDSA P-256)
  created_at   timestamptz not null default now()
);

create table if not exists public.orders (
  ref            text primary key,                     -- PP-YYMMDD-XXXXXX
  seller_id      text not null references public.sellers(seller_id) on delete cascade,
  offer_id       text not null,
  item_id        text,
  title          text not null,
  amount         numeric(14,2) not null check (amount > 0),
  currency       text not null check (currency in ('KES','USD')),
  charged_kes    numeric(14,2),
  method         text not null check (method in ('mpesa','paystack')),
  provider_ref   text,                                 -- M-Pesa receipt or Paystack reference
  buyer_phone    text,
  milestone      jsonb,
  delivery       text not null check (delivery in ('digital','service','pickup')),
  mode           text not null default 'live' check (mode in ('test','live')),
  created_at     timestamptz not null default now()
);
create index if not exists orders_seller_created on public.orders (seller_id, created_at desc);
create unique index if not exists orders_provider_ref on public.orders (method, provider_ref) where provider_ref is not null;

alter table public.sellers enable row level security;
alter table public.orders  enable row level security;

create policy "sellers manage own profile" on public.sellers
  for all using (owner = auth.uid()) with check (owner = auth.uid());

create policy "sellers read own orders" on public.orders
  for select using (seller_id in (select seller_id from public.sellers where owner = auth.uid()));

-- Demo/test rows only. Live rows must come from your payment server using the service role key.
create policy "sellers add test orders" on public.orders
  for insert with check (mode = 'test' and seller_id in (select seller_id from public.sellers where owner = auth.uid()));

create policy "sellers delete own orders" on public.orders
  for delete using (seller_id in (select seller_id from public.sellers where owner = auth.uid()));
`;

interface Row {
  ref: string; seller_id: string; offer_id: string; item_id: string | null; title: string; amount: number; currency: Order['currency'];
  charged_kes: number | null; method: Order['method']; provider_ref: string | null; buyer_phone: string | null;
  milestone: Order['milestone'] | null; delivery: Order['delivery']; mode: Order['mode']; created_at: string;
}

const toRow = (o: Order): Row => ({
  ref: o.ref, seller_id: o.sellerId, offer_id: o.offerId, item_id: o.itemId || null, title: o.title, amount: o.amount, currency: o.currency,
  charged_kes: o.chargedKes ?? null, method: o.method, provider_ref: o.providerRef ?? null, buyer_phone: o.buyerPhone ?? null,
  milestone: o.milestone ?? null, delivery: o.delivery, mode: o.mode, created_at: o.createdAt,
});

const fromRow = (r: Row, sellerName = ''): Order => ({
  ref: r.ref, offerId: r.offer_id, sellerId: r.seller_id, sellerName, itemId: r.item_id ?? '', title: r.title, amount: Number(r.amount),
  currency: r.currency, chargedKes: r.charged_kes === null ? undefined : Number(r.charged_kes), method: r.method, providerRef: r.provider_ref ?? undefined,
  buyerPhone: r.buyer_phone ?? undefined, milestone: r.milestone ?? undefined, delivery: r.delivery, mode: r.mode, createdAt: r.created_at,
});

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  sellerName: string;
  /** The signed-in user's JWT (e.g. from supabase-js). Falls back to the anon key, which RLS will reject for writes. */
  getAccessToken?: () => Promise<string | null>;
}

export class SupabaseOrderStore implements OrderStore {
  constructor(private cfg: SupabaseConfig) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = (await this.cfg.getAccessToken?.()) ?? this.cfg.anonKey;
    const res = await fetch(`${this.cfg.url.replace(/\/$/, '')}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: this.cfg.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async list() {
    const rows = await this.req<Row[]>('orders?select=*&order=created_at.desc');
    return rows.map((r) => fromRow(r, this.cfg.sellerName));
  }
  async add(order: Order) {
    const rows = await this.req<Row[]>('orders?on_conflict=ref', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(toRow(order)) });
    return rows.length > 0;
  }
  async remove(ref: string) { await this.req(`orders?ref=eq.${encodeURIComponent(ref)}`, { method: 'DELETE' }); }
  async clear() { await this.req('orders?ref=not.is.null', { method: 'DELETE' }); }
}
