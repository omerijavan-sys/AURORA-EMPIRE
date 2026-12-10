"use client";
// One interface, two implementations: the Worker API (D1 + Paystack) or this browser's localStorage (demo / mock).
// The app picks the API when /api/health says a database is bound, and falls back to local mode otherwise.

import type { Analytics } from "../analytics.ts";
import type { Affiliate, CheckoutRequest, CreatorStore, Health, InitResult, OrderSummary, OrderView, PublicStore, Quote } from "../types.ts";
import { LocalBackend } from "./local.ts";

export interface Backend {
  readonly kind: "remote" | "local";
  readonly health: Health;
  signup(username: string, displayName: string): Promise<{ token: string; username: string }>;
  myStore(token: string): Promise<CreatorStore>;
  saveStore(token: string, store: CreatorStore): Promise<CreatorStore>;
  analytics(token: string, days: number): Promise<Analytics>;
  orders(token: string): Promise<OrderSummary[]>;
  affiliates(token: string): Promise<Affiliate[]>;
  createAffiliate(token: string, a: { name: string; email?: string; commissionBps?: number }): Promise<Affiliate>;
  setAffiliateActive(token: string, id: string, active: boolean): Promise<void>;
  banks(token: string): Promise<{ name: string; code: string }[]>;
  setupPayout(token: string, p: { businessName: string; bankCode: string; bankName: string; accountNumber: string }): Promise<{ subaccount: string; label: string }>;
  uploadFile(token: string, file: File): Promise<{ fileKey: string; fileName: string }>;
  publicStore(username: string): Promise<PublicStore>;
  takenSlots(username: string, productId: string): Promise<number[]>;
  track(username: string, kind: "view" | "click", productId: string | null, ref: string | null): Promise<void>;
  quote(req: Partial<CheckoutRequest>): Promise<Quote>;
  initialize(req: CheckoutRequest): Promise<InitResult>;
  mockComplete(reference: string, key: string): Promise<void>;
  order(reference: string, key: string): Promise<OrderView>;
  linkUrl(username: string, productId: string, ref: string | null): string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.body && typeof init.body === "string") headers["Content-Type"] = "application/json";
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data.code || "error");
  return data as T;
}

export class RemoteBackend implements Backend {
  readonly kind = "remote" as const;
  readonly health: Health;
  constructor(health: Health) {
    this.health = health;
  }
  signup(username: string, displayName: string) {
    return call<{ token: string; username: string }>("/api/creators", { method: "POST", body: JSON.stringify({ username, displayName }) });
  }
  myStore(token: string) {
    return call<CreatorStore>("/api/creator", { token });
  }
  saveStore(token: string, store: CreatorStore) {
    return call<CreatorStore>("/api/creator", { method: "PUT", token, body: JSON.stringify(store) });
  }
  analytics(token: string, days: number) {
    return call<Analytics>(`/api/creator/analytics?days=${days}`, { token });
  }
  orders(token: string) {
    return call<OrderSummary[]>("/api/creator/orders", { token });
  }
  affiliates(token: string) {
    return call<Affiliate[]>("/api/creator/affiliates", { token });
  }
  createAffiliate(token: string, a: { name: string; email?: string; commissionBps?: number }) {
    return call<Affiliate>("/api/creator/affiliates", { method: "POST", token, body: JSON.stringify(a) });
  }
  async setAffiliateActive(token: string, id: string, active: boolean) {
    await call("/api/creator/affiliates", { method: "PATCH", token, body: JSON.stringify({ id, active }) });
  }
  banks(token: string) {
    return call<{ name: string; code: string }[]>("/api/creator/banks", { token });
  }
  setupPayout(token: string, p: { businessName: string; bankCode: string; bankName: string; accountNumber: string }) {
    return call<{ subaccount: string; label: string }>("/api/creator/payout", { method: "POST", token, body: JSON.stringify(p) });
  }
  uploadFile(token: string, file: File) {
    return call<{ fileKey: string; fileName: string }>(`/api/creator/files?name=${encodeURIComponent(file.name)}`, {
      method: "POST",
      token,
      body: file,
      headers: { "Content-Type": file.type || "application/octet-stream" },
    });
  }
  publicStore(username: string) {
    return call<PublicStore>(`/api/stores/${encodeURIComponent(username)}`);
  }
  async takenSlots(username: string, productId: string) {
    return (await call<{ taken: number[] }>(`/api/stores/${encodeURIComponent(username)}/slots?product=${encodeURIComponent(productId)}`)).taken;
  }
  async track(username: string, kind: "view" | "click", productId: string | null, ref: string | null) {
    try {
      await fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, kind, productId, ref }), keepalive: true });
    } catch {
      /* analytics never blocks the page */
    }
  }
  quote(req: Partial<CheckoutRequest>) {
    return call<Quote>("/api/checkout/quote", { method: "POST", body: JSON.stringify(req) });
  }
  initialize(req: CheckoutRequest) {
    return call<InitResult>("/api/checkout/initialize", { method: "POST", body: JSON.stringify(req) });
  }
  async mockComplete(reference: string, key: string) {
    await call("/api/checkout/mock-complete", { method: "POST", body: JSON.stringify({ reference, key }) });
  }
  order(reference: string, key: string) {
    return call<OrderView>(`/api/orders/${encodeURIComponent(reference)}?k=${encodeURIComponent(key)}`);
  }
  linkUrl(username: string, productId: string, ref: string | null) {
    return `/api/go/${encodeURIComponent(username)}/${encodeURIComponent(productId)}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;
  }
}

let cached: Promise<Backend> | null = null;

/** Remote when the Worker has a working D1 binding; local (this browser) otherwise. */
export function getBackend(): Promise<Backend> {
  if (!cached) {
    cached = (async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok) {
          const h = (await res.json()) as Health;
          if (h.db) return new RemoteBackend(h);
        }
      } catch {
        /* static host or offline */
      }
      return new LocalBackend();
    })();
  }
  return cached;
}

/** The demo store always runs locally, so nobody pays real money for sample products. */
export function getDemoBackend(): Backend {
  return new LocalBackend();
}

// ---------- creator key in this browser ----------

const KEY = "primestall.creator";

export function savedSession(): { token: string; username: string; kind: "remote" | "local" } | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && typeof v.token === "string" ? v : null;
  } catch {
    return null;
  }
}

export function saveSession(s: { token: string; username: string; kind: "remote" | "local" } | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
}

// ---------- affiliate attribution (30 days, last click wins) ----------

const REF_KEY = "primestall.ref";

export function rememberRef(username: string, ref: string | null) {
  if (!ref || !/^[a-z0-9]{4,16}$/.test(ref)) return;
  localStorage.setItem(`${REF_KEY}.${username}`, JSON.stringify({ ref, at: Date.now() }));
}

export function currentRef(username: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(`${REF_KEY}.${username}`) || "null") as { ref: string; at: number } | null;
    return v && Date.now() - v.at < 30 * 86_400_000 ? v.ref : null;
  } catch {
    return null;
  }
}
