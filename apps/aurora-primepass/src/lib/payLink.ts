/**
 * Zero-database checkout links.
 *   https://<base>?pay=<lz-string compressToEncodedURIComponent(JSON(SignedOffer))>
 * Everything the checkout needs travels in the URL; nothing is stored on a server.
 * Every link is signed, so a changed price or payout number is detected before anyone pays.
 */
import LZString from 'lz-string';
import { DELIVERY_LABEL, type Currency, type DeliveryType, type Item, type MpesaDestination, type OfferPayload, type Seller, type SignedOffer } from '../types';
import { sellerIdOf, sha256Hex, signText, verifyText, type StoredKey } from './crypto';

export const MAX_CODE_LENGTH = 7000; // compressed characters we are willing to decode
export const MAX_JSON_LENGTH = 30000;
export const SOFT_LINK_LIMIT = 1900; // beyond this, some apps truncate or refuse to open links
export const DEFAULT_LINK_BASE = import.meta.env.VITE_LINK_BASE || 'https://primegramx.co.ke/pay';

export class LinkError extends Error {}

const str = (v: unknown, max: number, field: string, required = false): string => {
  if (v === undefined || v === null || v === '') {
    if (required) throw new LinkError(`Missing ${field}`);
    return '';
  }
  if (typeof v !== 'string') throw new LinkError(`Invalid ${field}`);
  const t = v.trim();
  if (required && !t) throw new LinkError(`Missing ${field}`);
  if (t.length > max) throw new LinkError(`${field} is too long`);
  return t;
};

function httpsUrl(v: unknown, field: string): string {
  const s = str(v, 600, field);
  if (!s) return '';
  let u: URL;
  try { u = new URL(s); } catch { throw new LinkError(`${field} is not a valid link`); }
  if (u.protocol !== 'https:') throw new LinkError(`${field} must start with https://`);
  return u.toString();
}

function parseMpesa(v: unknown): MpesaDestination | undefined {
  if (!v) return undefined;
  const o = v as Partial<MpesaDestination>;
  if (!['till', 'paybill', 'phone'].includes(String(o.kind))) throw new LinkError('Invalid M-Pesa type');
  const number = str(o.number, 15, 'M-Pesa number', true).replace(/\s+/g, '');
  if (!/^\+?\d{5,13}$/.test(number)) throw new LinkError('M-Pesa number must be digits only');
  return { kind: o.kind as MpesaDestination['kind'], number, account: str(o.account, 30, 'account') || undefined };
}

function parseItem(raw: unknown): Item {
  const o = (raw ?? {}) as Partial<Item>;
  if (!['KES', 'USD'].includes(String(o.currency))) throw new LinkError('Invalid currency');
  if (!['digital', 'service', 'pickup'].includes(String(o.delivery))) throw new LinkError('Invalid delivery type');
  const currency = o.currency as Currency;
  const delivery = o.delivery as DeliveryType;
  const price = Number(o.price);
  const max = currency === 'KES' ? 250_000 : 5_000;
  if (!Number.isFinite(price) || price <= 0 || price > max) throw new LinkError(`Price must be between 0 and ${max.toLocaleString()} ${currency}`);
  if (currency === 'KES' && !Number.isInteger(price)) throw new LinkError('KSh prices must be whole numbers');
  const item: Item = {
    id: str(o.id, 24, 'item id', true),
    title: str(o.title, 80, 'title', true),
    description: str(o.description, 400, 'description') || undefined,
    price: Math.round(price * 100) / 100,
    currency,
    delivery,
  };
  if (delivery === 'digital') {
    const url = httpsUrl(o.digital?.url, 'download link');
    const note = str(o.digital?.note, 400, 'unlock note');
    if (!url && !note) throw new LinkError('Digital items need a download link or an unlock note');
    item.digital = { url: url || undefined, note: note || undefined };
  } else if (delivery === 'service') {
    const ms = Array.isArray(o.milestones) ? o.milestones : [];
    if (ms.length < 1 || ms.length > 8) throw new LinkError('Add 1 to 8 milestones');
    const milestones = ms.map((m, i) => ({ title: str(m?.title, 60, `milestone ${i + 1} title`, true), percent: Number(m?.percent) }));
    if (milestones.some((m) => !Number.isInteger(m.percent) || m.percent < 1 || m.percent > 100)) throw new LinkError('Milestone percentages must be whole numbers');
    if (milestones.reduce((s, m) => s + m.percent, 0) !== 100) throw new LinkError('Milestone percentages must add up to 100');
    item.milestones = milestones;
  } else {
    item.pickup = { location: str(o.pickup?.location, 160, 'pickup location', true), window: str(o.pickup?.window, 120, 'pickup time') || undefined };
  }
  return item;
}

/** Strictly validate decoded data. Anything unexpected throws, so a crafted link cannot smuggle content into the page. */
export function validateOffer(raw: unknown): OfferPayload {
  const o = (raw ?? {}) as Partial<OfferPayload>;
  if (o.v !== 1) throw new LinkError('Unsupported link version');
  const s = (o.seller ?? {}) as Partial<Seller>;
  const seller: Seller = {
    name: str(s.name, 60, 'seller name', true),
    handle: str(s.handle, 40, 'seller handle'),
    mpesa: parseMpesa(s.mpesa),
    paystack: str(s.paystack, 60, 'Paystack handle') || undefined,
  };
  if (!seller.mpesa && !seller.paystack) throw new LinkError('The seller has no payment method');
  if (!Array.isArray(o.items) || o.items.length < 1 || o.items.length > 30) throw new LinkError('A link holds 1 to 30 items');
  const items = o.items.map(parseItem);
  if (new Set(items.map((i) => i.id)).size !== items.length) throw new LinkError('Duplicate items');
  const fx = Number(o.kesPerUsd);
  if (!Number.isFinite(fx) || fx < 50 || fx > 500) throw new LinkError('Invalid exchange rate');
  return { v: 1, seller, items, kesPerUsd: fx, createdAt: str(o.createdAt, 40, 'date', true) };
}

export function encodeCode(signed: SignedOffer): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(signed));
}

export async function createSignedCode(payload: OfferPayload, key: StoredKey): Promise<string> {
  validateOffer(payload); // refuse to sign anything the checkout would reject
  const p = JSON.stringify(payload);
  return encodeCode({ p, k: key.pub, s: await signText(key.priv, p) });
}

export function buildUrl(base: string, code: string): string {
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}pay=${code}`;
}

export interface OpenedOffer {
  offer: OfferPayload;
  sellerId: string;
  /** Short ID of this exact offer; changes if any price/title/payout detail changes. */
  offerId: string;
}

export type OpenResult = { ok: true; value: OpenedOffer } | { ok: false; reason: 'damaged' | 'tampered' | 'invalid'; message: string };

/** Decode, check the signature, and validate. Never throws. */
export async function openCode(code: string): Promise<OpenResult> {
  try {
    if (!code || code.length > MAX_CODE_LENGTH) return { ok: false, reason: 'damaged', message: 'This link is empty or too long to be a PrimePass link.' };
    const json = LZString.decompressFromEncodedURIComponent(code);
    if (!json || json.length > MAX_JSON_LENGTH) return { ok: false, reason: 'damaged', message: 'This link is damaged. Ask the seller to send it again.' };
    const signed = JSON.parse(json) as Partial<SignedOffer>;
    if (typeof signed.p !== 'string' || typeof signed.s !== 'string' || typeof signed.k?.x !== 'string' || typeof signed.k?.y !== 'string') {
      return { ok: false, reason: 'damaged', message: 'This link is damaged. Ask the seller to send it again.' };
    }
    if (!(await verifyText(signed.k, signed.p, signed.s))) {
      return { ok: false, reason: 'tampered', message: 'This link was changed after the seller made it. Do not pay. Ask the seller for a fresh link.' };
    }
    const offer = validateOffer(JSON.parse(signed.p));
    return { ok: true, value: { offer, sellerId: await sellerIdOf(signed.k), offerId: (await sha256Hex(signed.p)).slice(0, 10) } };
  } catch (e) {
    return { ok: false, reason: 'invalid', message: e instanceof LinkError ? `This link has a problem: ${e.message}.` : 'This link could not be read.' };
  }
}

export function newItemId(): string {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return [...a].map((b) => (b % 36).toString(36)).join('');
}

/** Price of a milestone in the item's own currency, rounded so the parts always sum to the total. */
export function milestoneAmounts(item: Item): number[] {
  const ms = item.milestones ?? [];
  const dp = item.currency === 'KES' ? 0 : 2;
  const f = 10 ** dp;
  let paid = 0;
  return ms.map((m, i) => {
    if (i === ms.length - 1) return Math.round((item.price - paid) * f) / f;
    const a = Math.round(((item.price * m.percent) / 100) * f) / f;
    paid += a;
    return a;
  });
}

/** What the buyer is charged in KSh for an amount in `currency` (M-Pesa only charges KSh). */
export function toKes(amount: number, currency: Currency, kesPerUsd: number): number {
  return currency === 'KES' ? amount : Math.ceil(amount * kesPerUsd);
}

export const deliveryLabel = (d: DeliveryType) => DELIVERY_LABEL[d];
