// Creators, their storefronts, products and discount codes in D1.

import { dayKey } from "../analytics.ts";
import type { CreatorStore, Currency, Discount, EditableProduct, Profile, PublicStore } from "../types.ts";
import { cleanProfile, cleanStoreInput, newId, normalizeUsername, publicProduct, type StoreInput } from "../validate.ts";
import { randomToken, sha256Hex } from "./crypto.ts";
import type { D1Database } from "./env.ts";
import { HttpError } from "./http.ts";

export interface CreatorRow {
  id: string;
  username: string;
  token_hash: string;
  profile_json: string;
  currency: Currency;
  subaccount: string | null;
  payout_label: string | null;
  created_at: number;
}

interface ProductRow {
  id: string;
  creator_id: string;
  type: string;
  position: number;
  active: number;
  price_minor: number;
  public_json: string;
  secret_json: string;
}

interface DiscountRow {
  id: string;
  code: string;
  kind: "percent" | "amount";
  value: number;
  product_id: string | null;
  max_uses: number | null;
  expires_at: number | null;
  active: number;
}

export function rowToProduct(r: ProductRow): EditableProduct {
  const pub = JSON.parse(r.public_json) as Omit<EditableProduct, "secret">;
  return { ...pub, id: r.id, priceMinor: r.price_minor, active: !!r.active, secret: JSON.parse(r.secret_json || "{}") };
}

export function rowToDiscount(r: DiscountRow): Discount {
  return {
    id: r.id,
    code: r.code,
    kind: r.kind,
    value: r.value,
    productId: r.product_id,
    maxUses: r.max_uses,
    expiresAt: r.expires_at,
    active: !!r.active,
  };
}

export function starterProfile(username: string, displayName?: string): Profile {
  return cleanProfile({ displayName: displayName || username, bio: "", avatarEmoji: "✨", accent: "gold", affiliateBps: 2000 });
}

export async function createCreator(db: D1Database, rawUsername: unknown, displayName: unknown): Promise<{ token: string; username: string }> {
  const username = normalizeUsername(rawUsername);
  if (!username) throw new HttpError(400, "Usernames are 3–24 lowercase letters, numbers or _ (and some names are reserved).", "invalid");
  const token = "pst_" + randomToken(32);
  const profile = starterProfile(username, typeof displayName === "string" ? displayName : undefined);
  try {
    await db
      .prepare("INSERT INTO creators (id, username, token_hash, profile_json, currency, created_at) VALUES (?, ?, ?, ?, 'KES', ?)")
      .bind(newId("c_"), username, await sha256Hex(token), JSON.stringify(profile), Date.now())
      .run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, `@${username} is taken. Try another.`, "taken");
    throw e;
  }
  return { token, username };
}

export async function authCreator(db: D1Database, token: string | null): Promise<CreatorRow> {
  if (!token || !token.startsWith("pst_")) throw new HttpError(401, "Sign in with your creator key.", "auth");
  const row = await db.prepare("SELECT * FROM creators WHERE token_hash = ?").bind(await sha256Hex(token)).first<CreatorRow>();
  if (!row) throw new HttpError(401, "That creator key isn't valid.", "auth");
  return row;
}

export async function creatorByUsername(db: D1Database, username: unknown): Promise<CreatorRow> {
  const u = normalizeUsername(username);
  const row = u ? await db.prepare("SELECT * FROM creators WHERE username = ?").bind(u).first<CreatorRow>() : null;
  if (!row) throw new HttpError(404, "Store not found.", "not_found");
  return row;
}

export async function loadProducts(db: D1Database, creatorId: string): Promise<EditableProduct[]> {
  const res = await db.prepare("SELECT * FROM products WHERE creator_id = ? ORDER BY position, id").bind(creatorId).all<ProductRow>();
  return res.results.map(rowToProduct);
}

export async function loadProduct(db: D1Database, creatorId: string, productId: unknown): Promise<EditableProduct> {
  if (typeof productId !== "string") throw new HttpError(404, "Product not found.", "not_found");
  const r = await db.prepare("SELECT * FROM products WHERE creator_id = ? AND id = ?").bind(creatorId, productId).first<ProductRow>();
  if (!r) throw new HttpError(404, "Product not found.", "not_found");
  return rowToProduct(r);
}

export async function loadDiscounts(db: D1Database, creatorId: string): Promise<Discount[]> {
  const res = await db.prepare("SELECT * FROM discounts WHERE creator_id = ? ORDER BY code").bind(creatorId).all<DiscountRow>();
  return res.results.map(rowToDiscount);
}

export async function creatorStore(db: D1Database, c: CreatorRow): Promise<CreatorStore> {
  const [products, discounts] = await Promise.all([loadProducts(db, c.id), loadDiscounts(db, c.id)]);
  return {
    username: c.username,
    currency: c.currency,
    profile: JSON.parse(c.profile_json),
    products,
    discounts,
    payout: { subaccount: c.subaccount, label: c.payout_label },
  };
}

export async function publicStore(db: D1Database, username: unknown): Promise<PublicStore> {
  const c = await creatorByUsername(db, username);
  const products = (await loadProducts(db, c.id)).filter((p) => p.active).map(publicProduct);
  return { username: c.username, currency: c.currency, profile: JSON.parse(c.profile_json), products };
}

/** Replaces the creator's profile, products and discount codes with the cleaned input, in one transaction. */
export async function saveStore(db: D1Database, c: CreatorRow, raw: unknown): Promise<CreatorStore> {
  const input: StoreInput = cleanStoreInput(raw);
  const now = Date.now();
  // Product ids are global primary keys: refuse ids that belong to another creator.
  if (input.products.length) {
    const ids = input.products.map((p) => p.id);
    const clash = await db
      .prepare(`SELECT id FROM products WHERE creator_id != ? AND id IN (${ids.map(() => "?").join(",")}) LIMIT 1`)
      .bind(c.id, ...ids)
      .first();
    if (clash) throw new HttpError(409, "Product id clash. Reload and try again.");
  }
  const stmts = [
    db.prepare("UPDATE creators SET profile_json = ?, currency = ? WHERE id = ?").bind(JSON.stringify(input.profile), input.currency, c.id),
    db
      .prepare(`DELETE FROM products WHERE creator_id = ? AND id NOT IN (${input.products.map(() => "?").join(",") || "''"})`)
      .bind(c.id, ...input.products.map((p) => p.id)),
    ...input.products.map((p, i) => {
      const { secret, ...pub } = p;
      return db
        .prepare(
          `INSERT INTO products (id, creator_id, type, position, active, price_minor, public_json, secret_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET type = excluded.type, position = excluded.position, active = excluded.active,
             price_minor = excluded.price_minor, public_json = excluded.public_json, secret_json = excluded.secret_json,
             updated_at = excluded.updated_at
           WHERE products.creator_id = excluded.creator_id`,
        )
        .bind(p.id, c.id, p.type, i, p.active ? 1 : 0, p.priceMinor, JSON.stringify(pub), JSON.stringify(secret), now);
    }),
    db.prepare("DELETE FROM discounts WHERE creator_id = ?").bind(c.id),
    ...input.discounts.map((d) =>
      db
        .prepare(
          "INSERT INTO discounts (id, creator_id, code, kind, value, product_id, max_uses, expires_at, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(d.id, c.id, d.code, d.kind, d.value, d.productId, d.maxUses, d.expiresAt, d.active ? 1 : 0),
    ),
  ];
  await db.batch(stmts);
  const fresh = await db.prepare("SELECT * FROM creators WHERE id = ?").bind(c.id).first<CreatorRow>();
  return creatorStore(db, fresh!);
}

export async function takenSlots(db: D1Database, productId: string, now: number): Promise<number[]> {
  const res = await db
    .prepare("SELECT slot_start FROM bookings WHERE product_id = ? AND (status = 'confirmed' OR held_until > ?)")
    .bind(productId, now)
    .all<{ slot_start: number }>();
  return res.results.map((r) => r.slot_start);
}

export async function affiliateByCode(db: D1Database, creatorId: string, code: unknown) {
  if (typeof code !== "string" || !/^[a-z0-9]{4,16}$/.test(code)) return null;
  return db
    .prepare("SELECT id, code, commission_bps, email FROM affiliates WHERE creator_id = ? AND code = ? AND active = 1")
    .bind(creatorId, code)
    .first<{ id: string; code: string; commission_bps: number; email: string | null }>();
}

export async function track(db: D1Database, c: CreatorRow, kind: unknown, productId: unknown, ref: unknown): Promise<void> {
  if (kind !== "view" && kind !== "click") throw new HttpError(400, "Unknown event.");
  const aff = await affiliateByCode(db, c.id, ref);
  const pid = typeof productId === "string" && productId.length <= 40 ? productId : null;
  const now = Date.now();
  await db
    .prepare("INSERT INTO events (creator_id, product_id, affiliate_id, kind, day, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(c.id, kind === "click" ? pid : null, aff?.id ?? null, kind, dayKey(now), now)
    .run();
}
