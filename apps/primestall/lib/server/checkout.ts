// Checkout, payment confirmation and fulfilment. The rules that keep money safe:
//  1. The order (amount, currency, split) is priced and stored in D1 BEFORE the buyer pays.
//  2. An order becomes "paid" only after Paystack's verify API says success AND the verified amount and currency
//     equal the stored order. Webhook payload amounts are never trusted; the webhook is only a nudge to verify.
//  3. Marking paid is a conditional UPDATE (pending/failed → paid), so retries and duplicate webhooks are no-ops.
//  4. Files are only reachable through HMAC-signed links that expire; the order page itself needs the buyer's access key.

import { discountProblem, MIN_CHARGE_MINOR, priceOrder } from "../money.ts";
import { isValidSlot } from "../slots.ts";
import type { CheckoutRequest, Deliverable, Discount, EditableProduct, InitResult, OrderStatus, OrderView, Quote } from "../types.ts";
import { EMAIL_RE, normalizePhoneKE, str } from "../validate.ts";
import { linkSecret, newReference, randomToken, REFERENCE_RE, sha256Hex, signLink, timingSafeEqual, verifyLink, verifyPaystackSignature } from "./crypto.ts";
import { feeBps, paystackMode, type D1Database, type Env } from "./env.ts";
import { HttpError } from "./http.ts";
import { Paystack, PaystackError, type FetchLike } from "./paystack.ts";
import { affiliateByCode, creatorByUsername, loadProduct, rowToDiscount, type CreatorRow } from "./stores.ts";

export interface Deps {
  fetch?: FetchLike;
  now?: () => number;
}

export const SLOT_HOLD_MS = 15 * 60_000;
export const LINK_TTL_MS = 24 * 3_600_000;
export const MAX_DOWNLOADS = 50;

export interface OrderRow {
  reference: string;
  access_hash: string;
  creator_id: string;
  product_id: string;
  product_title: string;
  buyer_email: string;
  buyer_name: string | null;
  buyer_phone: string | null;
  method: string;
  mode: string;
  currency: string;
  subtotal_minor: number;
  discount_minor: number;
  bump_minor: number;
  total_minor: number;
  platform_fee_minor: number;
  affiliate_minor: number;
  creator_net_minor: number;
  discount_code: string | null;
  affiliate_id: string | null;
  slot_start: number | null;
  status: OrderStatus;
  status_note: string | null;
  paystack_id: string | null;
  channel: string | null;
  downloads: number;
  verified_at: number | null;
  created_at: number;
  paid_at: number | null;
}

interface Priced {
  creator: CreatorRow;
  product: EditableProduct;
  quote: Quote;
  discount: Discount | null;
  affiliateId: string | null;
}

async function discountUses(db: D1Database, creatorId: string, code: string): Promise<number> {
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM orders WHERE creator_id = ? AND discount_code = ? AND status = 'paid'")
    .bind(creatorId, code)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** Prices a checkout from D1 data only. Used for the live quote in the drawer and again at initialize. */
export async function priceCheckout(db: D1Database, env: Env, body: Partial<CheckoutRequest>, now: number): Promise<Priced> {
  const creator = await creatorByUsername(db, body.username);
  const product = await loadProduct(db, creator.id, body.productId);
  if (!product.active || product.type === "link") throw new HttpError(400, "This item isn't for sale.");
  const bumpMinor = body.bump && product.bump ? product.bump.priceMinor : 0;

  let discount: Discount | null = null;
  let discountError: string | null = null;
  const code = typeof body.discountCode === "string" ? body.discountCode.trim().toUpperCase().slice(0, 24) : "";
  if (code) {
    const row = await db.prepare("SELECT * FROM discounts WHERE creator_id = ? AND code = ?").bind(creator.id, code).first();
    const d = row ? rowToDiscount(row as never) : null;
    discountError = discountProblem(d, product.id, now, d ? await discountUses(db, creator.id, d.code) : 0);
    if (!discountError) discount = d;
  }

  const aff = await affiliateByCode(db, creator.id, body.ref);
  const buyer = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const selfReferral = !!aff?.email && aff.email.toLowerCase() === buyer;
  const affiliateBps = aff && !selfReferral ? product.affiliateBps || aff.commission_bps : 0;

  const priced = priceOrder({
    currency: creator.currency,
    priceMinor: product.priceMinor,
    bumpMinor,
    discount,
    feeBps: feeBps(env),
    affiliateBps,
  });
  return {
    creator,
    product,
    discount,
    affiliateId: affiliateBps ? aff!.id : null,
    quote: { ...priced, discountCode: discount?.code ?? null, discountError },
  };
}

export async function quote(db: D1Database, env: Env, body: Partial<CheckoutRequest>): Promise<Quote> {
  return (await priceCheckout(db, env, body, Date.now())).quote;
}

export async function initializeCheckout(env: Env, db: D1Database, raw: Partial<CheckoutRequest>, origin: string, deps: Deps = {}): Promise<InitResult> {
  const now = deps.now?.() ?? Date.now();
  const email = typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email)) throw new HttpError(400, "Enter a valid email for your receipt.");
  const method = raw.method === "mpesa" ? "mpesa" : "card";
  const { creator, product, quote: q, discount, affiliateId } = await priceCheckout(db, env, { ...raw, email }, now);
  if (raw.discountCode && q.discountError) throw new HttpError(400, q.discountError, "discount");
  if (q.total > 0 && q.total < MIN_CHARGE_MINOR) throw new HttpError(400, "The total is below the smallest amount we can charge.");

  let slot: number | null = null;
  if (product.type === "coaching") {
    if (typeof raw.slotStart !== "number" || !isValidSlot(product.coaching!, raw.slotStart, now)) throw new HttpError(400, "Pick an available time slot.", "slot");
    slot = raw.slotStart;
  }

  const mode = paystackMode(env);
  let phone: string | null = null;
  if (q.total > 0 && mode !== "mock" && method === "mpesa") {
    if (q.currency !== "KES") throw new HttpError(400, "M-Pesa works for KES prices only. Pay by card.");
    phone = normalizePhoneKE(raw.phone);
    if (!phone) throw new HttpError(400, "Enter your M-Pesa number, like 0712 345 678.", "phone");
  } else if (method === "mpesa") phone = normalizePhoneKE(raw.phone);

  const reference = newReference();
  const accessKey = randomToken(24);
  const orderUrl = `${origin}/order/${reference}?k=${accessKey}`;

  if (slot != null) {
    await db.prepare("DELETE FROM bookings WHERE product_id = ? AND slot_start = ? AND status = 'held' AND held_until <= ?").bind(product.id, slot, now).run();
    try {
      await db
        .prepare("INSERT INTO bookings (product_id, slot_start, order_ref, status, held_until) VALUES (?, ?, ?, 'held', ?)")
        .bind(product.id, slot, reference, now + SLOT_HOLD_MS)
        .run();
    } catch (e) {
      if (String(e).includes("UNIQUE") || String(e).includes("constraint")) throw new HttpError(409, "Someone just booked that slot. Pick another.", "slot");
      throw e;
    }
  }

  const payMethod = q.total === 0 ? "free" : mode === "mock" ? "mock" : method;
  await db.batch([
    db
      .prepare(
        `INSERT INTO orders (reference, access_hash, creator_id, product_id, product_title, buyer_email, buyer_name, buyer_phone, method, mode,
           currency, subtotal_minor, discount_minor, bump_minor, total_minor, platform_fee_minor, affiliate_minor, creator_net_minor,
           discount_code, affiliate_id, slot_start, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .bind(
        reference, await sha256Hex(accessKey), creator.id, product.id, product.title, email, str(raw.name, 80) || null, phone, payMethod, mode,
        q.currency, q.subtotal, q.discount, q.bump, q.total, q.platformFee, q.affiliate, q.creatorNet,
        discount?.code ?? null, affiliateId, slot, now,
      ),
    db
      .prepare("INSERT INTO events (creator_id, product_id, affiliate_id, kind, day, created_at) VALUES (?, ?, ?, 'checkout', ?, ?)")
      .bind(creator.id, product.id, affiliateId, new Date(now).toISOString().slice(0, 10), now),
  ]);

  if (q.total === 0) {
    await markPaid(db, reference, { id: null, channel: "free" }, now);
    return { status: "free", reference, orderUrl };
  }
  if (mode === "mock") return { status: "mock", reference, orderUrl, accessKey };

  const paystack = Paystack.fromEnv(env, deps.fetch)!;
  // The platform keeps fee + promoter commission; the rest settles to the creator's subaccount (when they've set one up).
  const split = creator.subaccount
    ? {
        subaccount: creator.subaccount,
        transactionCharge: q.platformFee + q.affiliate,
        bearer: (env.PAYSTACK_FEE_BEARER === "account" ? "account" : "subaccount") as "account" | "subaccount",
      }
    : {};
  const metadata = { app: "primestall", store: creator.username, product_id: product.id, order: reference };
  try {
    if (method === "mpesa") {
      const r = await paystack.chargeMpesa({ email, amount: q.total, reference, phone: phone!, metadata, ...split });
      return { status: "stk", reference, orderUrl, displayText: r.display_text || "Check your phone and enter your M-Pesa PIN to pay." };
    }
    const r = await paystack.initialize({
      email,
      amount: q.total,
      currency: q.currency,
      reference,
      callbackUrl: orderUrl,
      channels: q.currency === "KES" ? ["card", "mobile_money"] : ["card"],
      metadata,
      ...split,
    });
    return { status: "redirect", reference, orderUrl, authorizationUrl: r.authorization_url };
  } catch (e) {
    await db.batch([
      db.prepare("UPDATE orders SET status = 'failed', status_note = ? WHERE reference = ? AND status = 'pending'").bind(String((e as Error).message).slice(0, 200), reference),
      db.prepare("DELETE FROM bookings WHERE order_ref = ? AND status = 'held'").bind(reference),
    ]);
    throw e;
  }
}

/** pending/failed → paid, exactly once. Confirms the held slot in the same transaction. */
export async function markPaid(db: D1Database, reference: string, tx: { id: string | null; channel: string | null }, now: number): Promise<boolean> {
  const [upd] = await db.batch([
    db
      .prepare("UPDATE orders SET status = 'paid', paid_at = ?, paystack_id = ?, channel = ?, status_note = NULL WHERE reference = ? AND status IN ('pending','failed')")
      .bind(now, tx.id, tx.channel, reference),
    db.prepare("UPDATE bookings SET status = 'confirmed' WHERE order_ref = ? AND EXISTS (SELECT 1 FROM orders WHERE reference = ? AND status = 'paid')").bind(reference, reference),
  ]);
  const changed = (upd.meta.changes ?? 0) === 1;
  if (changed) {
    const o = await db.prepare("SELECT product_id, slot_start FROM orders WHERE reference = ?").bind(reference).first<{ product_id: string; slot_start: number | null }>();
    if (o?.slot_start != null) {
      const b = await db.prepare("SELECT order_ref FROM bookings WHERE product_id = ? AND slot_start = ?").bind(o.product_id, o.slot_start).first<{ order_ref: string }>();
      if (!b) {
        // The 15-minute hold lapsed before payment landed but nobody took the slot: book it now.
        await db.prepare("INSERT OR IGNORE INTO bookings (product_id, slot_start, order_ref, status, held_until) VALUES (?, ?, ?, 'confirmed', ?)").bind(o.product_id, o.slot_start, reference, now).run();
      }
      const again = await db.prepare("SELECT order_ref FROM bookings WHERE product_id = ? AND slot_start = ?").bind(o.product_id, o.slot_start).first<{ order_ref: string }>();
      if (again?.order_ref !== reference) {
        await db.prepare("UPDATE orders SET status_note = ? WHERE reference = ?").bind("Paid, but someone else booked this slot first: reschedule or refund.", reference).run();
      }
    }
  }
  return changed;
}

async function getOrder(db: D1Database, reference: string): Promise<OrderRow | null> {
  if (!REFERENCE_RE.test(reference)) return null;
  return db.prepare("SELECT * FROM orders WHERE reference = ?").bind(reference).first<OrderRow>();
}

/**
 * Asks Paystack for the truth about one order and records it. Safe to call any number of times.
 * `force` skips the 4-second throttle (webhooks); buyer polling is throttled so it can't hammer Paystack.
 */
export async function confirmOrder(env: Env, db: D1Database, reference: string, deps: Deps = {}, force = false): Promise<OrderRow | null> {
  const now = deps.now?.() ?? Date.now();
  const order = await getOrder(db, reference);
  if (!order || order.status === "paid" || order.status === "flagged" || order.mode === "mock") return order;
  if (!force && order.verified_at && now - order.verified_at < 4_000) return order;
  const paystack = Paystack.fromEnv(env, deps.fetch);
  if (!paystack) return order;
  await db.prepare("UPDATE orders SET verified_at = ? WHERE reference = ?").bind(now, reference).run();

  let tx;
  try {
    tx = await paystack.verify(reference);
  } catch (e) {
    // Paystack answers 400/404 for references it hasn't seen yet (buyer never reached checkout).
    if (e instanceof PaystackError && e.status >= 400 && e.status < 500) return order;
    throw e;
  }

  if (tx.status === "success") {
    const problems: string[] = [];
    if (tx.reference !== reference) problems.push(`reference ${tx.reference}`);
    if (tx.amount !== order.total_minor) problems.push(`amount ${tx.amount} ≠ ${order.total_minor}`);
    if (tx.currency.toUpperCase() !== order.currency) problems.push(`currency ${tx.currency} ≠ ${order.currency}`);
    if (problems.length) {
      await db
        .prepare("UPDATE orders SET status = 'flagged', status_note = ?, paystack_id = ? WHERE reference = ? AND status IN ('pending','failed')")
        .bind(("Payment did not match the order: " + problems.join(", ")).slice(0, 300), tx.id, reference)
        .run();
      console.warn("primestall: flagged order", reference, problems.join("; "));
    } else {
      await markPaid(db, reference, { id: tx.id || null, channel: tx.channel }, now);
    }
  } else if (tx.status === "failed" || tx.status === "reversed") {
    await db.batch([
      db.prepare("UPDATE orders SET status = 'failed', status_note = ? WHERE reference = ? AND status = 'pending'").bind(`Payment ${tx.status}.`, reference),
      db.prepare("DELETE FROM bookings WHERE order_ref = ? AND status = 'held'").bind(reference),
    ]);
  }
  return getOrder(db, reference);
}

/** POST /api/webhooks/paystack. Returns [status, body]. */
export async function handlePaystackWebhook(env: Env, db: D1Database, rawBody: string, signature: string | null, deps: Deps = {}): Promise<[number, unknown]> {
  const secret = env.PAYSTACK_SECRET_KEY?.trim();
  if (!secret) return [503, { error: "Payments are in mock mode; no webhook expected." }];
  if (!(await verifyPaystackSignature(rawBody, signature, secret))) return [401, { error: "Bad signature." }];

  let event: { event?: unknown; data?: { id?: unknown; reference?: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return [400, { error: "Bad JSON." }];
  }
  const name = typeof event.event === "string" ? event.event : "";
  const reference = typeof event.data?.reference === "string" ? event.data.reference : "";
  const eventId = `${name}:${String(event.data?.id ?? "")}:${reference}`.slice(0, 200);

  const seen = await db.prepare("SELECT 1 FROM webhook_events WHERE id = ?").bind(eventId).first();
  if (seen) return [200, { ok: true, duplicate: true }];

  // Only our own references (the Paystack account may serve other apps too). The payload's amount is ignored:
  // confirmOrder re-fetches the transaction from Paystack and compares it with the stored order.
  if (name === "charge.success" && REFERENCE_RE.test(reference)) await confirmOrder(env, db, reference, deps, true);

  await db.prepare("INSERT OR IGNORE INTO webhook_events (id, received_at) VALUES (?, ?)").bind(eventId, deps.now?.() ?? Date.now()).run();
  return [200, { ok: true }];
}

async function checkAccess(order: OrderRow | null, key: unknown): Promise<OrderRow> {
  if (!order || typeof key !== "string" || key.length > 100 || !timingSafeEqual(order.access_hash, await sha256Hex(key))) {
    throw new HttpError(404, "Order not found. Use the link from your checkout.", "not_found");
  }
  return order;
}

/** Mock mode only: the drawer's "Simulate payment" button. Refused whenever a Paystack key is configured. */
export async function completeMockPayment(env: Env, db: D1Database, reference: unknown, key: unknown): Promise<void> {
  if (paystackMode(env) !== "mock") throw new HttpError(403, "Mock payments are off because Paystack keys are set.");
  const order = await checkAccess(typeof reference === "string" ? await getOrder(db, reference) : null, key);
  if (order.mode !== "mock") throw new HttpError(403, "Not a mock order.");
  await markPaid(db, order.reference, { id: "mock_" + order.reference, channel: "mock" }, Date.now());
}

export async function orderView(env: Env, db: D1Database, reference: string, key: unknown, origin: string, deps: Deps = {}): Promise<OrderView> {
  let order = await checkAccess(await getOrder(db, reference), key);
  if (order.status === "pending" || order.status === "failed") {
    try {
      order = (await confirmOrder(env, db, reference, deps)) ?? order;
    } catch (e) {
      console.error("verify failed", e); // keep showing "pending"; the webhook or the next poll will settle it
    }
  }
  const now = deps.now?.() ?? Date.now();
  const creator = await db.prepare("SELECT username, profile_json FROM creators WHERE id = ?").bind(order.creator_id).first<{ username: string; profile_json: string }>();
  let product: EditableProduct | null = null;
  try {
    product = await loadProduct(db, order.creator_id, order.product_id);
  } catch {
    /* deleted since */
  }
  const deliverables: Deliverable[] = [];
  if (order.status === "paid" && product) {
    const secret = await linkSecret(env);
    const link = async (item: "main" | "bump") => {
      const exp = now + LINK_TTL_MS;
      return { url: `${origin}/api/download/${await signLink({ ref: order.reference, item, exp }, secret)}`, expiresAt: exp };
    };
    const s = product.secret;
    if (product.type === "download") {
      deliverables.push(
        s.fileUrl || s.fileKey
          ? { kind: "download", title: s.fileName || product.title, ...(await link("main")) }
          : { kind: "download", title: product.title, note: "The creator will send your file to your email." },
      );
    } else if (product.type === "coaching") {
      deliverables.push({
        kind: "booking",
        title: product.title,
        slotStart: order.slot_start ?? undefined,
        durationMin: product.coaching?.durationMin,
        url: s.meetingUrl,
        note: order.status_note ?? (s.meetingUrl ? "Join with this link at your time." : "The creator will email you the call link."),
      });
    } else if (product.type === "community") {
      deliverables.push({
        kind: "community",
        title: `Join ${product.community?.platform ?? "the community"}`,
        url: s.inviteUrl,
        note: s.inviteUrl ? undefined : "The creator will add you and email you.",
      });
    }
    if (order.bump_minor > 0 && product.bump) {
      deliverables.push(
        s.bumpFileUrl || s.bumpFileKey
          ? { kind: "bump", title: product.bump.title, ...(await link("bump")) }
          : { kind: "bump", title: product.bump.title, note: "Included: the creator will send it to your email." },
      );
    }
  }
  const profile = creator ? (JSON.parse(creator.profile_json) as { displayName?: string }) : {};
  return {
    reference: order.reference,
    status: order.status,
    statusNote: order.status === "paid" ? null : order.status_note,
    product: { title: product?.title ?? order.product_title, type: product?.type ?? "download", emoji: product?.emoji ?? "✨" },
    store: { username: creator?.username ?? "", displayName: profile.displayName ?? creator?.username ?? "" },
    currency: order.currency as OrderView["currency"],
    totalMinor: order.total_minor,
    buyerEmail: order.buyer_email,
    deliverables,
  };
}

/** GET /api/download/:token → the file (R2) or a redirect to the creator's private link. */
export async function download(env: Env, db: D1Database, token: string, deps: Deps = {}): Promise<Response> {
  const now = deps.now?.() ?? Date.now();
  const claims = await verifyLink(token, await linkSecret(env), now);
  if (!claims) throw new HttpError(410, "This download link has expired. Open your order page to get a fresh one.", "expired");
  const order = await getOrder(db, claims.ref);
  if (!order || order.status !== "paid") throw new HttpError(404, "Order not found.");
  if (order.downloads >= MAX_DOWNLOADS) throw new HttpError(429, "Download limit reached for this order. Contact the creator.");
  const product = await loadProduct(db, order.creator_id, order.product_id);
  const s = product.secret;
  const key = claims.item === "main" ? s.fileKey : s.bumpFileKey;
  const url = claims.item === "main" ? s.fileUrl : s.bumpFileUrl;
  if (claims.item === "bump" && order.bump_minor === 0) throw new HttpError(404, "Not part of this order.");
  await db.prepare("UPDATE orders SET downloads = downloads + 1 WHERE reference = ?").bind(order.reference).run();
  if (key && env.FILES) {
    const obj = await env.FILES.get(key);
    if (obj) {
      const name = key.split("/").pop()!.replace(/"/g, "");
      return new Response(obj.body, {
        headers: {
          "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream",
          "Content-Disposition": `attachment; filename="${name}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
  }
  if (url) return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  throw new HttpError(404, "The creator hasn't attached this file yet.");
}
