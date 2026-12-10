// Validation for everything a creator or buyer sends. Shared by the Worker and the local mode so both reject the same input.

import { isBps, isMinor, MAX_PRICE_MINOR } from "./money.ts";
import { DEFAULT_COACHING } from "./slots.ts";
import type { CoachingConfig, Currency, Discount, EditableProduct, Profile, ProductSecret, ProductType } from "./types.ts";

export class InputError extends Error {}

export const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_]{1,22}[a-z0-9])$/;
export const RESERVED = new Set([
  "admin", "api", "dashboard", "login", "signup", "settings", "store", "stores", "checkout", "order", "orders",
  "pay", "help", "support", "about", "terms", "privacy", "primestall", "demo", "www", "app", "static", "assets",
]);
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
export const MAX_PRODUCTS = 40;
export const MAX_DISCOUNTS = 50;

export function normalizeUsername(u: unknown): string | null {
  if (typeof u !== "string") return null;
  const s = u.trim().replace(/^@/, "").toLowerCase();
  return USERNAME_RE.test(s) && !RESERVED.has(s) ? s : null;
}

export function str(v: unknown, max: number, fallback = ""): string {
  if (typeof v !== "string") return fallback;
  // Drop control characters; keep emoji and newlines.
  return v.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim().slice(0, max);
}

/** https URLs only (http allowed for localhost while developing). Returns "" for anything else. */
export function safeUrl(v: unknown, max = 600): string {
  const s = str(v, max);
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) return u.toString();
  } catch {
    /* fall through */
  }
  return "";
}

export function normalizePhoneKE(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.replace(/[\s()-]/g, "");
  let m: RegExpExecArray | null;
  if ((m = /^\+?254([17]\d{8})$/.exec(d))) return "+254" + m[1];
  if ((m = /^0([17]\d{8})$/.exec(d))) return "+254" + m[1];
  if ((m = /^([17]\d{8})$/.exec(d))) return "+254" + m[1];
  return null;
}

function int(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fallback;
}

function coaching(v: unknown): CoachingConfig {
  const c = (v && typeof v === "object" ? v : {}) as Partial<CoachingConfig>;
  const days = Array.isArray(c.days) ? [...new Set(c.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : DEFAULT_COACHING.days;
  const startHour = int(c.startHour, 0, 23, DEFAULT_COACHING.startHour);
  return {
    durationMin: int(c.durationMin, 15, 180, DEFAULT_COACHING.durationMin),
    days: days.length ? days : DEFAULT_COACHING.days,
    startHour,
    endHour: Math.max(startHour + 1, int(c.endHour, 1, 24, DEFAULT_COACHING.endHour)),
    tzOffsetMin: int(c.tzOffsetMin, -720, 840, DEFAULT_COACHING.tzOffsetMin),
    leadHours: int(c.leadHours, 0, 336, DEFAULT_COACHING.leadHours),
    horizonDays: int(c.horizonDays, 1, 60, DEFAULT_COACHING.horizonDays),
  };
}

const TYPES: ProductType[] = ["download", "coaching", "community", "link"];

export function cleanProduct(raw: unknown, position: number): EditableProduct {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const type = TYPES.includes(p.type as ProductType) ? (p.type as ProductType) : null;
  if (!type) throw new InputError("Unknown product type.");
  const id = typeof p.id === "string" && ID_RE.test(p.id) ? p.id : null;
  if (!id) throw new InputError("Bad product id.");
  const title = str(p.title, 90);
  if (!title) throw new InputError("Every product needs a title.");
  const priceMinor = type === "link" ? 0 : p.priceMinor;
  if (!isMinor(priceMinor)) throw new InputError(`"${title}": price must be between 0 and ${MAX_PRICE_MINOR / 100}.`);
  const compareAt = isMinor(p.compareAtMinor) && (p.compareAtMinor as number) > priceMinor ? (p.compareAtMinor as number) : null;
  const rawBump = p.bump as Record<string, unknown> | null | undefined;
  let bump = null;
  if (type !== "link" && rawBump && str(rawBump.title, 80)) {
    if (!isMinor(rawBump.priceMinor) || rawBump.priceMinor === 0) throw new InputError(`"${title}": the add-on needs a price.`);
    bump = { title: str(rawBump.title, 80), description: str(rawBump.description, 200), priceMinor: rawBump.priceMinor };
  }
  const s = (p.secret && typeof p.secret === "object" ? p.secret : {}) as Record<string, unknown>;
  const secret: ProductSecret = {};
  const fileUrl = safeUrl(s.fileUrl);
  if (fileUrl) secret.fileUrl = fileUrl;
  if (typeof s.fileKey === "string" && /^files\/[A-Za-z0-9_-]{6,40}\/[A-Za-z0-9_.-]{1,120}$/.test(s.fileKey)) secret.fileKey = s.fileKey;
  const fileName = str(s.fileName, 120);
  if (fileName) secret.fileName = fileName;
  const meetingUrl = safeUrl(s.meetingUrl);
  if (meetingUrl) secret.meetingUrl = meetingUrl;
  const inviteUrl = safeUrl(s.inviteUrl);
  if (inviteUrl) secret.inviteUrl = inviteUrl;
  const bumpFileUrl = safeUrl(s.bumpFileUrl);
  if (bumpFileUrl) secret.bumpFileUrl = bumpFileUrl;
  if (typeof s.bumpFileKey === "string" && /^files\/[A-Za-z0-9_-]{6,40}\/[A-Za-z0-9_.-]{1,120}$/.test(s.bumpFileKey)) secret.bumpFileKey = s.bumpFileKey;
  const linkUrl = type === "link" ? safeUrl((p.link as { url?: unknown } | null)?.url) : "";
  if (type === "link" && !linkUrl) throw new InputError(`"${title}": add the https link it should open.`);
  return {
    id,
    type,
    title,
    subtitle: str(p.subtitle, 140),
    description: str(p.description, 1500),
    emoji: str(p.emoji, 8) || "✨",
    priceMinor,
    compareAtMinor: type === "link" ? null : compareAt,
    badge: str(p.badge, 40),
    cta: str(p.cta, 30),
    active: p.active !== false,
    affiliateBps: isBps(p.affiliateBps, 9_000) ? p.affiliateBps : 0,
    bump,
    coaching: type === "coaching" ? coaching(p.coaching) : null,
    community: type === "community" ? { platform: str((p.community as { platform?: unknown } | null)?.platform, 30) || "Community" } : null,
    link: type === "link" ? { url: linkUrl } : null,
    secret,
  } satisfies EditableProduct & { position?: number } as EditableProduct;
}

export function cleanProfile(raw: unknown): Profile {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const so = (p.socials && typeof p.socials === "object" ? p.socials : {}) as Record<string, unknown>;
  const handle = (v: unknown) => str(v, 60).replace(/^@/, "").replace(/[^A-Za-z0-9._+-]/g, "");
  const accents = ["gold", "crimson", "emerald", "violet"] as const;
  return {
    displayName: str(p.displayName, 60) || "My store",
    bio: str(p.bio, 280),
    avatarUrl: safeUrl(p.avatarUrl),
    avatarEmoji: str(p.avatarEmoji, 8) || "✨",
    socials: {
      instagram: handle(so.instagram) || undefined,
      tiktok: handle(so.tiktok) || undefined,
      x: handle(so.x) || undefined,
      youtube: handle(so.youtube) || undefined,
      whatsapp: str(so.whatsapp, 20).replace(/[^0-9+]/g, "") || undefined,
    },
    accent: accents.includes(p.accent as (typeof accents)[number]) ? (p.accent as Profile["accent"]) : "gold",
    affiliateBps: isBps(p.affiliateBps, 9_000) ? p.affiliateBps : 2_000,
  };
}

export function cleanDiscount(raw: unknown, productIds: Set<string>): Discount {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = typeof d.id === "string" && ID_RE.test(d.id) ? d.id : null;
  if (!id) throw new InputError("Bad discount id.");
  const code = str(d.code, 24).toUpperCase();
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) throw new InputError("Discount codes are 3–24 letters, numbers, - or _.");
  const kind = d.kind === "amount" ? "amount" : "percent";
  const value = d.value;
  if (kind === "percent" && !(isBps(value) && value > 0)) throw new InputError(`${code}: percent must be 1–100.`);
  if (kind === "amount" && !(isMinor(value) && value > 0)) throw new InputError(`${code}: amount must be above 0.`);
  const productId = typeof d.productId === "string" && productIds.has(d.productId) ? d.productId : null;
  return {
    id,
    code,
    kind,
    value: value as number,
    productId,
    maxUses: typeof d.maxUses === "number" && Number.isInteger(d.maxUses) && d.maxUses > 0 ? d.maxUses : null,
    expiresAt: typeof d.expiresAt === "number" && Number.isSafeInteger(d.expiresAt) && d.expiresAt > 0 ? d.expiresAt : null,
    active: d.active !== false,
  };
}

export interface StoreInput {
  profile: Profile;
  currency: Currency;
  products: EditableProduct[];
  discounts: Discount[];
}

export function cleanStoreInput(raw: unknown): StoreInput {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const productsRaw = Array.isArray(b.products) ? b.products : [];
  if (productsRaw.length > MAX_PRODUCTS) throw new InputError(`Up to ${MAX_PRODUCTS} products.`);
  const products = productsRaw.map((p, i) => cleanProduct(p, i));
  const ids = new Set(products.map((p) => p.id));
  if (ids.size !== products.length) throw new InputError("Duplicate product id.");
  const discountsRaw = Array.isArray(b.discounts) ? b.discounts : [];
  if (discountsRaw.length > MAX_DISCOUNTS) throw new InputError(`Up to ${MAX_DISCOUNTS} discount codes.`);
  const discounts = discountsRaw.map((d) => cleanDiscount(d, ids));
  const codes = new Set(discounts.map((d) => d.code));
  if (codes.size !== discounts.length) throw new InputError("Two discount codes are the same.");
  return {
    profile: cleanProfile(b.profile),
    currency: b.currency === "USD" ? "USD" : "KES",
    products,
    discounts,
  };
}

/** Strip everything buyers must not see. */
export function publicProduct(p: EditableProduct): Omit<EditableProduct, "secret"> {
  const { secret: _secret, ...rest } = p;
  return rest;
}

export function newId(prefix = ""): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return prefix + s;
}
