// Thin Paystack REST client. `fetchImpl` is injectable so tests can stand in for api.paystack.co.

import type { Env } from "./env.ts";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class PaystackError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface VerifiedTransaction {
  id: string;
  status: string; // success | failed | abandoned | reversed | ongoing | pending | ...
  reference: string;
  amount: number; // minor units, as Paystack reports it
  currency: string;
  channel: string | null;
  paidAt: string | null;
}

export class Paystack {
  private base: string;
  private secret: string;
  private fetchImpl: FetchLike;
  constructor(secret: string, fetchImpl?: FetchLike, base?: string) {
    this.secret = secret;
    // Wrapped: calling the global fetch as a method of another object throws "Illegal invocation" in Workers.
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
    this.base = (base || "https://api.paystack.co").replace(/\/$/, "");
  }

  static fromEnv(env: Env, fetchImpl?: FetchLike): Paystack | null {
    const key = env.PAYSTACK_SECRET_KEY?.trim();
    return key ? new Paystack(key, fetchImpl, env.PAYSTACK_API_BASE) : null;
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(this.base + path, {
      method,
      headers: { Authorization: `Bearer ${this.secret}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json: { status?: boolean; message?: string; data?: unknown } = {};
    try {
      json = (await res.json()) as typeof json;
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok || json.status === false) {
      throw new PaystackError(typeof json.message === "string" ? json.message.slice(0, 200) : `Paystack HTTP ${res.status}`, res.status);
    }
    return json.data as T;
  }

  /** Hosted checkout (cards, and M-Pesa on Paystack's page). Amount in minor units. */
  initialize(p: {
    email: string;
    amount: number;
    currency: string;
    reference: string;
    callbackUrl: string;
    channels: string[];
    metadata: Record<string, unknown>;
    subaccount?: string;
    transactionCharge?: number;
    bearer?: "account" | "subaccount";
  }) {
    return this.call<{ authorization_url: string; access_code: string; reference: string }>("POST", "/transaction/initialize", {
      email: p.email,
      amount: p.amount,
      currency: p.currency,
      reference: p.reference,
      callback_url: p.callbackUrl,
      channels: p.channels,
      metadata: p.metadata,
      ...(p.subaccount ? { subaccount: p.subaccount, transaction_charge: p.transactionCharge, bearer: p.bearer } : {}),
    });
  }

  /** M-Pesa STK push straight to the buyer's phone (KES only). */
  chargeMpesa(p: {
    email: string;
    amount: number;
    reference: string;
    phone: string; // +2547XXXXXXXX
    metadata: Record<string, unknown>;
    subaccount?: string;
    transactionCharge?: number;
    bearer?: "account" | "subaccount";
  }) {
    return this.call<{ status: string; reference: string; display_text?: string }>("POST", "/charge", {
      email: p.email,
      amount: p.amount,
      currency: "KES",
      reference: p.reference,
      mobile_money: { phone: p.phone, provider: "mpesa" },
      metadata: p.metadata,
      ...(p.subaccount ? { subaccount: p.subaccount, transaction_charge: p.transactionCharge, bearer: p.bearer } : {}),
    });
  }

  async verify(reference: string): Promise<VerifiedTransaction> {
    const d = await this.call<Record<string, unknown>>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
    return {
      id: String(d.id ?? ""),
      status: String(d.status ?? ""),
      reference: String(d.reference ?? ""),
      amount: typeof d.amount === "number" ? d.amount : Number.NaN,
      currency: String(d.currency ?? ""),
      channel: typeof d.channel === "string" ? d.channel : null,
      paidAt: typeof d.paid_at === "string" ? d.paid_at : null,
    };
  }

  listBanks(currency: string) {
    return this.call<{ name: string; code: string; type?: string }[]>("GET", `/bank?currency=${encodeURIComponent(currency)}&perPage=200`);
  }

  createSubaccount(p: { businessName: string; bankCode: string; accountNumber: string; percentageCharge: number; email?: string }) {
    return this.call<{ subaccount_code: string; settlement_bank?: string; account_number?: string }>("POST", "/subaccount", {
      business_name: p.businessName,
      settlement_bank: p.bankCode,
      account_number: p.accountNumber,
      percentage_charge: p.percentageCharge,
      primary_contact_email: p.email,
    });
  }
}
