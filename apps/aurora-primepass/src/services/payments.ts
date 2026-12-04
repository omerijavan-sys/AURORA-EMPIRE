/**
 * Modular payment adapters.
 *
 * Two modes:
 *  - SIMULATOR (default): no money moves. Used for demos and testing. Orders and receipts are marked TEST MODE.
 *  - LIVE: set VITE_PAYMENTS_PROXY_URL to YOUR server. The browser never holds Daraja or Paystack secrets;
 *    the proxy does OAuth, STK Push, Paystack initialise/verify and receives the provider callbacks.
 *
 * Proxy contract (JSON):
 *   POST /mpesa/stk-push      { phone: "2547…", amountKes, reference, seller: {kind, number, account?}, description }
 *                              -> { checkoutRequestId }
 *   GET  /mpesa/status?id=…   -> { state: "pending"|"success"|"cancelled"|"failed", message, receipt? }
 *   POST /paystack/initialize { amount, currency, email, reference, subaccount?, callbackUrl }
 *                              -> { authorizationUrl }
 *   GET  /paystack/verify?reference=… -> { state: "success"|"failed"|"pending", message, providerRef? }
 */
import type { Currency, MpesaDestination, PayMethod, Seller } from '../types';
import { normalizeKenyanPhone } from '../lib/format';

export const PROXY = (import.meta.env.VITE_PAYMENTS_PROXY_URL || '').replace(/\/$/, '');
export const isLive = Boolean(PROXY);

export type SimOutcome = 'success' | 'cancelled' | 'failed';

export interface PayRequest {
  reference: string;
  title: string;
  /** Amount in `currency`. */
  amount: number;
  currency: Currency;
  /** KSh to charge through M-Pesa (already converted for USD items). */
  amountKes: number;
  seller: Seller;
  phone?: string;
  email?: string;
  /** Simulator only. */
  outcome?: SimOutcome;
}

export type PayState = 'pending' | 'success' | 'cancelled' | 'failed';
export interface PayUpdate { state: PayState; message: string; providerRef?: string }

export interface PaymentAdapter {
  id: PayMethod;
  label: string;
  live: boolean;
  /** Can this seller be paid with this adapter for this currency? */
  available(seller: Seller, currency: Currency): { ok: true } | { ok: false; reason: string };
  start(req: PayRequest, onUpdate: (u: PayUpdate) => void): Promise<PayUpdate>;
}

export class PaymentError extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function proxy<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new PaymentError(body.error || `Payment server error (${res.status})`);
  return body;
}

function simReceipt(prefix: string): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return prefix + [...a].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
}

/* ------------------------------ M-Pesa Daraja ------------------------------ */

export const mpesaAdapter: PaymentAdapter = {
  id: 'mpesa',
  label: 'M-Pesa Express',
  live: isLive,
  available(seller) {
    return seller.mpesa ? { ok: true } : { ok: false, reason: 'This seller has not set up M-Pesa.' };
  },
  async start(req, onUpdate) {
    const phone = normalizeKenyanPhone(req.phone ?? '');
    if (!phone) throw new PaymentError('Enter a valid Safaricom number, e.g. 0712 345 678');
    if (!Number.isInteger(req.amountKes) || req.amountKes < 1) throw new PaymentError('M-Pesa amounts must be whole shillings');
    if (req.amountKes > 250_000) throw new PaymentError('M-Pesa allows up to KSh 250,000 per transaction');
    const dest = req.seller.mpesa as MpesaDestination;

    if (!isLive) {
      onUpdate({ state: 'pending', message: 'Sending the M-Pesa prompt…' });
      await sleep(900);
      onUpdate({ state: 'pending', message: `Simulated prompt sent to ${req.phone}. Enter your PIN on your phone.` });
      await sleep(1800);
      const outcome = req.outcome ?? 'success';
      if (outcome === 'cancelled') return { state: 'cancelled', message: 'Request cancelled on the phone (simulated).' };
      if (outcome === 'failed') return { state: 'failed', message: 'Insufficient funds (simulated).' };
      return { state: 'success', message: 'Payment received (simulated).', providerRef: simReceipt('SIM') };
    }

    onUpdate({ state: 'pending', message: 'Sending the M-Pesa prompt…' });
    const { checkoutRequestId } = await proxy<{ checkoutRequestId: string }>('/mpesa/stk-push', {
      method: 'POST',
      body: JSON.stringify({ phone, amountKes: req.amountKes, reference: req.reference, seller: dest, description: req.title.slice(0, 13) }),
    });
    onUpdate({ state: 'pending', message: 'Check your phone and enter your M-Pesa PIN.' });
    const deadline = Date.now() + 90_000; // Daraja prompts time out at about 60-90 seconds
    while (Date.now() < deadline) {
      await sleep(3000);
      const s = await proxy<{ state: PayState; message: string; receipt?: string }>(`/mpesa/status?id=${encodeURIComponent(checkoutRequestId)}`).catch(() => null);
      if (s && s.state !== 'pending') return { state: s.state, message: s.message, providerRef: s.receipt };
    }
    return { state: 'failed', message: 'No confirmation received. If you were charged, contact the seller with your M-Pesa message.' };
  },
};

/* --------------------------------- Paystack -------------------------------- */

const PENDING_KEY = 'primepass:v1:paystack-pending';

export interface PendingPaystack { reference: string; returnUrl: string; payload: unknown }

export function savePendingPaystack(p: PendingPaystack): void {
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
}
export function takePendingPaystack(reference: string): PendingPaystack | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as PendingPaystack | null;
    if (p && p.reference === reference) { sessionStorage.removeItem(PENDING_KEY); return p; }
  } catch { /* ignore */ }
  return null;
}

/** After Paystack redirects back (?reference=…), confirm the payment with your server. */
export async function verifyPaystack(reference: string): Promise<PayUpdate> {
  const v = await proxy<PayUpdate>(`/paystack/verify?reference=${encodeURIComponent(reference)}`);
  return v;
}

export const paystackAdapter: PaymentAdapter = {
  id: 'paystack',
  label: 'Card · Paystack',
  live: isLive,
  available(seller) {
    return seller.paystack ? { ok: true } : { ok: false, reason: 'This seller has not set up card payments.' };
  },
  async start(req, onUpdate) {
    if (!isLive) {
      // The simulator never asks for card details. A real card form must only ever be Paystack's own page.
      onUpdate({ state: 'pending', message: 'Opening Paystack test checkout (simulated)…' });
      await sleep(1400);
      const outcome = req.outcome ?? 'success';
      if (outcome === 'cancelled') return { state: 'cancelled', message: 'Payment window closed (simulated).' };
      if (outcome === 'failed') return { state: 'failed', message: 'Card declined (simulated).' };
      return { state: 'success', message: 'Card payment approved (simulated).', providerRef: simReceipt('PSK') };
    }
    if (!req.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(req.email)) throw new PaymentError('Enter your email so Paystack can send your receipt');
    onUpdate({ state: 'pending', message: 'Redirecting to Paystack…' });
    const { authorizationUrl } = await proxy<{ authorizationUrl: string }>('/paystack/initialize', {
      method: 'POST',
      body: JSON.stringify({ amount: req.amount, currency: req.currency, email: req.email, reference: req.reference, subaccount: req.seller.paystack, callbackUrl: location.href }),
    });
    if (!/^https:\/\/([\w-]+\.)*paystack\.(com|co)\//.test(authorizationUrl)) throw new PaymentError('Unexpected payment page address. Cancelled for your safety.');
    location.assign(authorizationUrl);
    return new Promise<PayUpdate>(() => { /* page is leaving */ });
  },
};

export const ADAPTERS: Record<PayMethod, PaymentAdapter> = { mpesa: mpesaAdapter, paystack: paystackAdapter };
