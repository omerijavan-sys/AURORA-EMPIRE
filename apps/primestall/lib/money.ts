// Money math. Every amount is an integer number of minor units (KES 1,500 = 150000). No floats touch a price.

import type { Currency, Discount, Quote } from "./types.ts";

export const MAX_PRICE_MINOR = 100_000_000_00; // KES 100M: keeps every product below Number.MAX_SAFE_INTEGER / 10_000
export const MIN_CHARGE_MINOR = 100; // smallest paid order (KES 1); 0 means a free order

export function isMinor(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= MAX_PRICE_MINOR;
}

export function isBps(n: unknown, max = 10_000): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= max;
}

/** floor(amount × bps / 10000) in integers. */
export function bpsOf(amount: number, bps: number): number {
  return Math.floor((amount * bps) / 10_000);
}

/** round-half-up(amount × bps / 10000) in integers. */
export function bpsOfRounded(amount: number, bps: number): number {
  return Math.floor((amount * bps + 5_000) / 10_000);
}

export function formatMoney(minor: number, currency: Currency | string = "KES"): string {
  const whole = Math.floor(Math.abs(minor) / 100);
  const cents = Math.abs(minor) % 100;
  const sign = minor < 0 ? "-" : "";
  const body = whole.toLocaleString("en-US") + (cents ? "." + String(cents).padStart(2, "0") : "");
  return `${sign}${currency} ${body}`;
}

/** "1,500" or "1500.50" → 150000 / 150050. Returns null for anything that isn't a plain amount. */
export function parseMoney(input: string): number | null {
  const s = input.replace(/[,\s]/g, "");
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const minor = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return isMinor(minor) ? minor : null;
}

export function percentOff(price: number, compareAt: number | null): number {
  if (!compareAt || compareAt <= price || compareAt === 0) return 0;
  return Math.round(((compareAt - price) * 100) / compareAt);
}

export interface PricingInput {
  currency: Currency;
  priceMinor: number;
  bumpMinor: number; // 0 when no bump was chosen
  discount: Discount | null; // already validated for this product / time / uses
  feeBps: number; // platform fee
  affiliateBps: number; // 0 when no valid promoter
}

/**
 * The single place that decides who gets what.
 *   total     = price − discount + bump        (the discount applies to the main product only)
 *   fee       = round(total × feeBps)          (platform)
 *   affiliate = floor(total × affiliateBps), never more than total − fee
 *   net       = total − fee − affiliate        (creator)
 * The three parts always add up to the total exactly.
 */
export function priceOrder(p: PricingInput): Omit<Quote, "discountCode" | "discountError"> {
  if (!isMinor(p.priceMinor) || !isMinor(p.bumpMinor)) throw new Error("bad amount");
  if (!isBps(p.feeBps, 5_000) || !isBps(p.affiliateBps, 9_000)) throw new Error("bad rate");
  const subtotal = p.priceMinor;
  let discount = 0;
  if (p.discount) {
    discount = p.discount.kind === "percent" ? bpsOf(subtotal, Math.min(p.discount.value, 10_000)) : Math.min(p.discount.value, subtotal);
  }
  const bump = p.bumpMinor;
  const total = subtotal - discount + bump;
  const platformFee = bpsOfRounded(total, p.feeBps);
  const affiliate = Math.min(bpsOf(total, p.affiliateBps), total - platformFee);
  const creatorNet = total - platformFee - affiliate;
  return { currency: p.currency, subtotal, discount, bump, total, platformFee, affiliate, creatorNet };
}

/** Why a discount code can't be used, or null when it can. `uses` counts paid orders that used it. */
export function discountProblem(d: Discount | null | undefined, productId: string, now: number, uses: number): string | null {
  if (!d || !d.active) return "That code isn't valid.";
  if (d.productId && d.productId !== productId) return "That code is for a different product.";
  if (d.expiresAt && now > d.expiresAt) return "That code has expired.";
  if (d.maxUses != null && uses >= d.maxUses) return "That code has been fully used.";
  return null;
}
