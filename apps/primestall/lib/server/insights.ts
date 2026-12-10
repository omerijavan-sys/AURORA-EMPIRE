// Creator dashboard data: analytics, orders, promoters (affiliates) and payout setup.

import { buildAnalytics, dayKey, type Analytics, type EventAgg, type OrderAgg } from "../analytics.ts";
import { isBps } from "../money.ts";
import type { Affiliate, OrderSummary } from "../types.ts";
import { EMAIL_RE, newId, str } from "../validate.ts";
import { feeBps, type D1Database, type Env } from "./env.ts";
import { HttpError } from "./http.ts";
import { Paystack, type FetchLike } from "./paystack.ts";
import { loadProducts, type CreatorRow } from "./stores.ts";

export async function analytics(db: D1Database, c: CreatorRow, days: number, now = Date.now()): Promise<Analytics> {
  const d = Math.min(Math.max(Math.floor(days) || 30, 1), 365);
  const since = dayKey(now - (d - 1) * 86_400_000);
  const sinceMs = Date.parse(since + "T00:00:00Z");
  const [ev, ord, products] = await Promise.all([
    db
      .prepare(
        `SELECT kind, product_id AS productId, affiliate_id AS affiliateId, day, COUNT(*) AS n FROM events
         WHERE creator_id = ? AND day >= ? GROUP BY kind, product_id, affiliate_id, day`,
      )
      .bind(c.id, since)
      .all<EventAgg>(),
    db
      .prepare(
        `SELECT product_id AS productId, affiliate_id AS affiliateId, strftime('%Y-%m-%d', paid_at / 1000, 'unixepoch') AS day,
           COUNT(*) AS orders, SUM(total_minor) AS gross, SUM(platform_fee_minor) AS fees, SUM(affiliate_minor) AS affiliate,
           SUM(creator_net_minor) AS net
         FROM orders WHERE creator_id = ? AND status = 'paid' AND paid_at >= ? GROUP BY product_id, affiliate_id, day`,
      )
      .bind(c.id, sinceMs)
      .all<OrderAgg>(),
    loadProducts(db, c.id),
  ]);
  return buildAnalytics(ev.results, ord.results, products.map((p) => ({ id: p.id, title: p.title, emoji: p.emoji })), d, now);
}

export async function listOrders(db: D1Database, c: CreatorRow, limit = 200): Promise<OrderSummary[]> {
  const res = await db
    .prepare(
      `SELECT o.*, a.code AS affiliate_code FROM orders o LEFT JOIN affiliates a ON a.id = o.affiliate_id
       WHERE o.creator_id = ? AND (o.status != 'pending' OR o.created_at > ?)
       ORDER BY o.created_at DESC LIMIT ?`,
    )
    .bind(c.id, Date.now() - 86_400_000, Math.min(limit, 500))
    .all<Record<string, unknown>>();
  return res.results.map((r) => ({
    reference: r.reference as string,
    productId: r.product_id as string,
    productTitle: r.product_title as string,
    buyerEmail: r.buyer_email as string,
    buyerName: (r.buyer_name as string) ?? null,
    method: r.method as OrderSummary["method"],
    mode: r.mode as OrderSummary["mode"],
    currency: r.currency as OrderSummary["currency"],
    totalMinor: r.total_minor as number,
    platformFeeMinor: r.platform_fee_minor as number,
    affiliateMinor: r.affiliate_minor as number,
    creatorNetMinor: r.creator_net_minor as number,
    discountCode: (r.discount_code as string) ?? null,
    affiliateCode: (r.affiliate_code as string) ?? null,
    slotStart: (r.slot_start as number) ?? null,
    status: r.status as OrderSummary["status"],
    statusNote: (r.status_note as string) ?? null,
    createdAt: r.created_at as number,
    paidAt: (r.paid_at as number) ?? null,
  }));
}

function affCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  for (const b of crypto.getRandomValues(new Uint8Array(8))) s += alphabet[b % alphabet.length];
  return s;
}

export async function listAffiliates(db: D1Database, c: CreatorRow): Promise<Affiliate[]> {
  const res = await db.prepare("SELECT * FROM affiliates WHERE creator_id = ? ORDER BY created_at DESC").bind(c.id).all<Record<string, unknown>>();
  return res.results.map((r) => ({
    id: r.id as string,
    code: r.code as string,
    name: r.name as string,
    email: (r.email as string) ?? null,
    commissionBps: r.commission_bps as number,
    active: !!r.active,
    createdAt: r.created_at as number,
  }));
}

/** The 1-click "Generate affiliate link" tool. */
export async function createAffiliate(env: Env, db: D1Database, c: CreatorRow, body: Record<string, unknown>): Promise<Affiliate> {
  const name = str(body.name, 60);
  if (!name) throw new HttpError(400, "Give the promoter a name.");
  const email = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
  if (email && !EMAIL_RE.test(email)) throw new HttpError(400, "That email doesn't look right.");
  const profile = JSON.parse(c.profile_json) as { affiliateBps?: number };
  const commissionBps = isBps(body.commissionBps, 9_000) ? body.commissionBps : (profile.affiliateBps ?? 2_000);
  if (commissionBps + feeBps(env) > 10_000) throw new HttpError(400, "Commission too high.");
  const count = await db.prepare("SELECT COUNT(*) AS n FROM affiliates WHERE creator_id = ?").bind(c.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= 500) throw new HttpError(400, "Up to 500 promoters per store.");
  const a: Affiliate = { id: newId("a_"), code: affCode(), name, email, commissionBps, active: true, createdAt: Date.now() };
  await db
    .prepare("INSERT INTO affiliates (id, creator_id, code, name, email, commission_bps, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)")
    .bind(a.id, c.id, a.code, a.name, a.email, a.commissionBps, a.createdAt)
    .run();
  return a;
}

export async function setAffiliateActive(db: D1Database, c: CreatorRow, id: unknown, active: boolean): Promise<void> {
  if (typeof id !== "string") throw new HttpError(400, "Missing id.");
  await db.prepare("UPDATE affiliates SET active = ? WHERE id = ? AND creator_id = ?").bind(active ? 1 : 0, id, c.id).run();
}

/** Creates the Paystack subaccount the creator's share settles into. Mock mode stores a fake code. */
export async function setupPayout(env: Env, db: D1Database, c: CreatorRow, body: Record<string, unknown>, fetchImpl?: FetchLike) {
  const businessName = str(body.businessName, 80);
  const bankCode = str(body.bankCode, 40);
  const bankName = str(body.bankName, 60);
  const accountNumber = str(body.accountNumber, 30).replace(/\s/g, "");
  if (!businessName || !bankCode || !/^[0-9A-Za-z+]{5,30}$/.test(accountNumber)) throw new HttpError(400, "Fill in the business name, bank and account number.");
  const paystack = Paystack.fromEnv(env, fetchImpl);
  const label = `${bankName || bankCode} ••${accountNumber.slice(-4)}`;
  let code: string;
  if (paystack) {
    const sub = await paystack.createSubaccount({
      businessName,
      bankCode,
      accountNumber,
      percentageCharge: feeBps(env) / 100, // the per-transaction transaction_charge overrides this anyway
    });
    code = sub.subaccount_code;
  } else {
    code = "ACCT_mock_" + newId();
  }
  await db.prepare("UPDATE creators SET subaccount = ?, payout_label = ? WHERE id = ?").bind(code, label, c.id).run();
  return { subaccount: code, label };
}
