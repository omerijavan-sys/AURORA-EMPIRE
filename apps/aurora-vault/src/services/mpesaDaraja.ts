/**
 * M-Pesa Daraja (Lipa Na M-Pesa Online) STK Push — client stub for "Goal Lock" jars.
 *
 * SECURITY: the browser must never hold the Daraja consumer key/secret or passkey.
 * In production set VITE_DARAJA_PROXY_URL to a server endpoint you control
 * (see supabase/functions/mpesa-stk-push) which performs OAuth + STK Push and
 * receives Safaricom's callback. Without it, this module runs a local simulator
 * so the full Goal Lock flow can be demoed offline.
 */

export interface StkPushRequest {
  phone: string;
  amount: number;
  /** Shown on the customer's phone (max 12 chars on Daraja). */
  accountReference: string;
  transactionDesc: string;
}

export interface StkPushResponse {
  merchantRequestId: string;
  checkoutRequestId: string;
  responseCode: string;
  customerMessage: string;
  simulated: boolean;
}

export type StkStatus = 'pending' | 'success' | 'cancelled' | 'failed';

export interface StkStatusResult {
  status: StkStatus;
  resultDesc: string;
  mpesaReceipt?: string;
}

export class DarajaError extends Error {}

/** Normalise 07XX / 01XX / +2547XX / 2547XX into Daraja's 2547XXXXXXXX format. */
export function normalizeKenyanPhone(input: string): string | null {
  const digits = input.replace(/[^\d]/g, '');
  let n: string;
  if (/^0[17]\d{8}$/.test(digits)) n = `254${digits.slice(1)}`;
  else if (/^254[17]\d{8}$/.test(digits)) n = digits;
  else if (/^[17]\d{8}$/.test(digits)) n = `254${digits}`;
  else return null;
  return n;
}

/** Daraja timestamp: YYYYMMDDHHmmss (EAT). Exposed for server implementations. */
export function darajaTimestamp(date = new Date()): string {
  const eat = new Date(date.getTime() + 3 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${eat.getUTCFullYear()}${p(eat.getUTCMonth() + 1)}${p(eat.getUTCDate())}${p(eat.getUTCHours())}${p(eat.getUTCMinutes())}${p(eat.getUTCSeconds())}`;
}

/** Password = base64(Shortcode + Passkey + Timestamp). Server-side only — shown for reference. */
export function darajaPassword(shortcode: string, passkey: string, timestamp: string): string {
  return btoa(`${shortcode}${passkey}${timestamp}`);
}

const PROXY = import.meta.env.VITE_DARAJA_PROXY_URL;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const simulated = new Map<string, number>();

function validate(req: StkPushRequest): string {
  const phone = normalizeKenyanPhone(req.phone);
  if (!phone) throw new DarajaError('Enter a valid Safaricom number, e.g. 0712 345 678');
  if (!Number.isInteger(req.amount) || req.amount < 1) throw new DarajaError('STK amount must be a whole number of at least KSh 1');
  if (req.amount > 250_000) throw new DarajaError('M-Pesa limit is KSh 250,000 per transaction');
  return phone;
}

/** Trigger an STK Push prompt on the user's phone to move money into a Goal Lock jar. */
export async function initiateStkPush(req: StkPushRequest): Promise<StkPushResponse> {
  const phone = validate(req);
  const payload = {
    phone,
    amount: req.amount,
    accountReference: req.accountReference.replace(/[^\w ]/g, '').slice(0, 12) || 'AuroraVault',
    transactionDesc: req.transactionDesc.slice(0, 13),
  };

  if (PROXY) {
    const res = await fetch(`${PROXY.replace(/\/$/, '')}/stk-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.ResponseCode !== '0') {
      throw new DarajaError(body.errorMessage ?? body.CustomerMessage ?? `STK Push failed (${res.status})`);
    }
    return {
      merchantRequestId: body.MerchantRequestID,
      checkoutRequestId: body.CheckoutRequestID,
      responseCode: body.ResponseCode,
      customerMessage: body.CustomerMessage,
      simulated: false,
    };
  }

  await sleep(900);
  const id = `ws_CO_${darajaTimestamp()}${Math.floor(Math.random() * 1e6)}`;
  simulated.set(id, Date.now());
  return {
    merchantRequestId: `${Math.floor(Math.random() * 1e5)}-${Math.floor(Math.random() * 1e8)}-1`,
    checkoutRequestId: id,
    responseCode: '0',
    customerMessage: 'Success. Request accepted for processing',
    simulated: true,
  };
}

/** Poll the status of an STK Push (Daraja STK Query, or the simulator). */
export async function queryStkStatus(checkoutRequestId: string): Promise<StkStatusResult> {
  if (PROXY) {
    const res = await fetch(`${PROXY.replace(/\/$/, '')}/stk-status?id=${encodeURIComponent(checkoutRequestId)}`);
    if (!res.ok) return { status: 'pending', resultDesc: 'Waiting for confirmation' };
    const body = await res.json();
    const code = String(body.ResultCode ?? '');
    if (code === '') return { status: 'pending', resultDesc: 'Waiting for PIN entry' };
    if (code === '0') return { status: 'success', resultDesc: body.ResultDesc, mpesaReceipt: body.MpesaReceiptNumber };
    if (code === '1032') return { status: 'cancelled', resultDesc: 'Request cancelled by user' };
    return { status: 'failed', resultDesc: body.ResultDesc ?? 'Payment failed' };
  }

  const started = simulated.get(checkoutRequestId);
  if (!started) return { status: 'failed', resultDesc: 'Unknown request' };
  if (Date.now() - started < 1800) return { status: 'pending', resultDesc: 'Enter your M-PESA PIN on your phone' };
  simulated.delete(checkoutRequestId);
  const receipt = `TL${Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, 'X')}`;
  return { status: 'success', resultDesc: 'The service request is processed successfully.', mpesaReceipt: receipt };
}

/** Convenience: push + poll until a terminal state (max ~60s, Daraja's prompt timeout). */
export async function stkPushAndWait(
  req: StkPushRequest,
  onUpdate?: (s: StkStatusResult) => void,
): Promise<StkStatusResult & { checkoutRequestId: string; simulated: boolean }> {
  const push = await initiateStkPush(req);
  onUpdate?.({ status: 'pending', resultDesc: push.customerMessage });
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    await sleep(push.simulated ? 700 : 3000);
    const s = await queryStkStatus(push.checkoutRequestId);
    onUpdate?.(s);
    if (s.status !== 'pending') return { ...s, checkoutRequestId: push.checkoutRequestId, simulated: push.simulated };
  }
  return { status: 'failed', resultDesc: 'Timed out waiting for M-PESA PIN', checkoutRequestId: push.checkoutRequestId, simulated: push.simulated };
}
