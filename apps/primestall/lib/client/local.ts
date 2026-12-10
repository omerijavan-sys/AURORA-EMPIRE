"use client";
// Local mode: the whole product in this browser's localStorage, with mock payments. Used for the demo store and
// whenever the deployment has no D1 database. Pricing, validation and analytics are the same code the Worker runs.

import { buildAnalytics, dayKey, type EventAgg, type OrderAgg } from "../analytics.ts";
import { discountProblem, MIN_CHARGE_MINOR, priceOrder } from "../money.ts";
import { isValidSlot } from "../slots.ts";
import type {
  Affiliate, CheckoutRequest, CreatorStore, Deliverable, EditableProduct, Health, InitResult, OrderStatus, OrderSummary, OrderView,
  PublicStore, Quote,
} from "../types.ts";
import { cleanProfile, cleanStoreInput, EMAIL_RE, newId, normalizePhoneKE, normalizeUsername, publicProduct } from "../validate.ts";
import type { Backend } from "./backend.ts";
import { ApiError } from "./backend.ts";
import { demoStore } from "./demo.ts";

interface LocalOrder extends OrderSummary {
  accessKey: string;
  bumpMinor: number;
  creator: string;
}

interface LocalCreator {
  token: string;
  store: CreatorStore;
  affiliates: Affiliate[];
  orders: LocalOrder[];
  events: { kind: "view" | "click" | "checkout"; productId: string | null; affiliateId: string | null; at: number }[];
  bookings: { productId: string; slot: number; ref: string; status: "held" | "confirmed"; heldUntil: number }[];
}

interface LocalDb {
  v: 1;
  creators: Record<string, LocalCreator>;
}

const KEY = "primestall.local.v1";
const FEE_BPS = 500;

function load(): LocalDb {
  let db: LocalDb | null = null;
  try {
    db = JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    db = null;
  }
  if (!db || db.v !== 1) db = { v: 1, creators: {} };
  if (!db.creators.demo) {
    db.creators.demo = { token: "pst_demo_" + newId(), store: demoStore(), affiliates: [], orders: [], events: [], bookings: [] };
  }
  return db;
}

function save(db: LocalDb) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    throw new ApiError("This browser's storage is full.", 507, "storage");
  }
}

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

function byToken(db: LocalDb, token: string): LocalCreator {
  const c = Object.values(db.creators).find((x) => x.token === token);
  if (!c) throw new ApiError("That creator key isn't valid on this device.", 401, "auth");
  return c;
}

function byUsername(db: LocalDb, username: string): LocalCreator {
  const u = username.toLowerCase().replace(/^@/, "");
  const c = db.creators[u];
  if (!c) throw new ApiError("Store not found.", 404, "not_found");
  return c;
}

export class LocalBackend implements Backend {
  readonly kind = "local" as const;
  readonly health: Health = { ok: true, db: false, paystack: "mock", feeBps: FEE_BPS, files: false };

  async signup(username: string, displayName: string) {
    await delay();
    const u = normalizeUsername(username);
    if (!u) throw new ApiError("Usernames are 3–24 lowercase letters, numbers or _ (and some names are reserved).", 400, "invalid");
    const db = load();
    if (db.creators[u]) throw new ApiError(`@${u} is taken on this device. Try another.`, 409, "taken");
    const token = "pst_local_" + newId() + newId();
    db.creators[u] = {
      token,
      store: {
        username: u,
        currency: "KES",
        profile: cleanProfile({ displayName: displayName || u, avatarEmoji: "✨", accent: "gold", affiliateBps: 2000 }),
        products: [],
        discounts: [],
        payout: { subaccount: null, label: null },
      },
      affiliates: [],
      orders: [],
      events: [],
      bookings: [],
    };
    save(db);
    return { token, username: u };
  }

  async myStore(token: string) {
    return structuredClone(byToken(load(), token).store);
  }

  async saveStore(token: string, store: CreatorStore) {
    await delay();
    const db = load();
    const c = byToken(db, token);
    let input;
    try {
      input = cleanStoreInput(store);
    } catch (e) {
      throw new ApiError((e as Error).message, 400, "invalid");
    }
    c.store = { ...c.store, profile: input.profile, currency: input.currency, products: input.products, discounts: input.discounts };
    save(db);
    return structuredClone(c.store);
  }

  async analytics(token: string, days: number) {
    const c = byToken(load(), token);
    const now = Date.now();
    const since = now - days * 86_400_000;
    const ev = new Map<string, EventAgg>();
    for (const e of c.events) {
      if (e.at < since) continue;
      const k = `${e.kind}|${e.productId}|${e.affiliateId}|${dayKey(e.at)}`;
      const a = ev.get(k) ?? { kind: e.kind, productId: e.productId, affiliateId: e.affiliateId, day: dayKey(e.at), n: 0 };
      a.n++;
      ev.set(k, a);
    }
    const ord = new Map<string, OrderAgg>();
    for (const o of c.orders) {
      if (o.status !== "paid" || !o.paidAt || o.paidAt < since) continue;
      const aff = c.affiliates.find((a) => a.code === o.affiliateCode)?.id ?? null;
      const k = `${o.productId}|${aff}|${dayKey(o.paidAt)}`;
      const a = ord.get(k) ?? { productId: o.productId, affiliateId: aff, day: dayKey(o.paidAt), orders: 0, gross: 0, fees: 0, affiliate: 0, net: 0 };
      a.orders++;
      a.gross += o.totalMinor;
      a.fees += o.platformFeeMinor;
      a.affiliate += o.affiliateMinor;
      a.net += o.creatorNetMinor;
      ord.set(k, a);
    }
    return buildAnalytics([...ev.values()], [...ord.values()], c.store.products.map((p) => ({ id: p.id, title: p.title, emoji: p.emoji })), days, now);
  }

  async orders(token: string) {
    return byToken(load(), token)
      .orders.slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ accessKey: _a, bumpMinor: _b, creator: _c, ...o }) => o);
  }

  async affiliates(token: string) {
    return byToken(load(), token).affiliates.slice().sort((a, b) => b.createdAt - a.createdAt);
  }

  async createAffiliate(token: string, a: { name: string; email?: string; commissionBps?: number }) {
    const db = load();
    const c = byToken(db, token);
    if (!a.name.trim()) throw new ApiError("Give the promoter a name.", 400, "invalid");
    const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
    let code = "";
    for (const b of crypto.getRandomValues(new Uint8Array(8))) code += alphabet[b % alphabet.length];
    const aff: Affiliate = {
      id: newId("a_"),
      code,
      name: a.name.trim().slice(0, 60),
      email: a.email?.trim().toLowerCase() || null,
      commissionBps: a.commissionBps ?? c.store.profile.affiliateBps,
      active: true,
      createdAt: Date.now(),
    };
    c.affiliates.push(aff);
    save(db);
    return aff;
  }

  async setAffiliateActive(token: string, id: string, active: boolean) {
    const db = load();
    const a = byToken(db, token).affiliates.find((x) => x.id === id);
    if (a) a.active = active;
    save(db);
  }

  async banks() {
    return [
      { name: "M-PESA (mock)", code: "MPESA" },
      { name: "Equity Bank (mock)", code: "68" },
      { name: "KCB Bank (mock)", code: "01" },
    ];
  }

  async setupPayout(token: string, p: { businessName: string; bankCode: string; bankName: string; accountNumber: string }) {
    await delay(300);
    const db = load();
    const c = byToken(db, token);
    if (!p.businessName || !p.bankCode || p.accountNumber.length < 5) throw new ApiError("Fill in the business name, bank and account number.", 400, "invalid");
    const r = { subaccount: "ACCT_mock_" + newId(), label: `${p.bankName} ••${p.accountNumber.slice(-4)}` };
    c.store.payout = r;
    save(db);
    return r;
  }

  async uploadFile(): Promise<{ fileKey: string; fileName: string }> {
    throw new ApiError("File uploads need the Cloudflare deployment. Paste a private file link instead.", 501, "no_files");
  }

  async publicStore(username: string): Promise<PublicStore> {
    const c = byUsername(load(), username);
    return {
      username: c.store.username,
      currency: c.store.currency,
      profile: c.store.profile,
      products: c.store.products.filter((p) => p.active).map(publicProduct),
    };
  }

  async takenSlots(username: string, productId: string) {
    const now = Date.now();
    return byUsername(load(), username)
      .bookings.filter((b) => b.productId === productId && (b.status === "confirmed" || b.heldUntil > now))
      .map((b) => b.slot);
  }

  async track(username: string, kind: "view" | "click", productId: string | null, ref: string | null) {
    const db = load();
    const c = db.creators[username];
    if (!c) return;
    const aff = c.affiliates.find((a) => a.code === ref && a.active)?.id ?? null;
    c.events.push({ kind, productId: kind === "click" ? productId : null, affiliateId: aff, at: Date.now() });
    if (c.events.length > 5000) c.events.splice(0, c.events.length - 5000);
    save(db);
  }

  private price(c: LocalCreator, req: Partial<CheckoutRequest>): { quote: Quote; product: EditableProduct; affCode: string | null } {
    const product = c.store.products.find((p) => p.id === req.productId && p.active);
    if (!product || product.type === "link") throw new ApiError("This item isn't for sale.", 400, "invalid");
    const code = (req.discountCode ?? "").trim().toUpperCase();
    const d = code ? c.store.discounts.find((x) => x.code === code) ?? null : null;
    const uses = d ? c.orders.filter((o) => o.discountCode === d.code && o.status === "paid").length : 0;
    const discountError = code ? discountProblem(d, product.id, Date.now(), uses) : null;
    const aff = c.affiliates.find((a) => a.code === req.ref && a.active);
    const self = !!aff?.email && aff.email === req.email?.trim().toLowerCase();
    const affBps = aff && !self ? product.affiliateBps || aff.commissionBps : 0;
    const q = priceOrder({
      currency: c.store.currency,
      priceMinor: product.priceMinor,
      bumpMinor: req.bump && product.bump ? product.bump.priceMinor : 0,
      discount: discountError ? null : d,
      feeBps: FEE_BPS,
      affiliateBps: affBps,
    });
    return { quote: { ...q, discountCode: discountError ? null : d?.code ?? null, discountError }, product, affCode: affBps ? aff!.code : null };
  }

  async quote(req: Partial<CheckoutRequest>) {
    return this.price(byUsername(load(), req.username ?? ""), req).quote;
  }

  async initialize(req: CheckoutRequest): Promise<InitResult> {
    await delay(250);
    const db = load();
    const c = byUsername(db, req.username);
    const email = req.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new ApiError("Enter a valid email for your receipt.", 400, "invalid");
    const { quote: q, product, affCode } = this.price(c, req);
    if (req.discountCode && q.discountError) throw new ApiError(q.discountError, 400, "discount");
    if (q.total > 0 && q.total < MIN_CHARGE_MINOR) throw new ApiError("The total is below the smallest amount we can charge.", 400, "invalid");
    const now = Date.now();
    let slot: number | null = null;
    if (product.type === "coaching") {
      const taken = c.bookings.filter((b) => b.productId === product.id && (b.status === "confirmed" || b.heldUntil > now)).map((b) => b.slot);
      if (typeof req.slotStart !== "number" || !isValidSlot(product.coaching!, req.slotStart, now) || taken.includes(req.slotStart)) {
        throw new ApiError("Pick an available time slot.", 400, "slot");
      }
      slot = req.slotStart;
    }
    const reference = "PS" + (newId() + newId()).toUpperCase().slice(0, 20);
    const accessKey = newId() + newId();
    if (slot != null) c.bookings.push({ productId: product.id, slot, ref: reference, status: "held", heldUntil: now + 15 * 60_000 });
    c.orders.push({
      reference,
      accessKey,
      creator: c.store.username,
      productId: product.id,
      productTitle: product.title,
      buyerEmail: email,
      buyerName: req.name?.trim() || null,
      method: q.total === 0 ? "free" : "mock",
      mode: "mock",
      currency: q.currency,
      totalMinor: q.total,
      bumpMinor: q.bump,
      platformFeeMinor: q.platformFee,
      affiliateMinor: q.affiliate,
      creatorNetMinor: q.creatorNet,
      discountCode: q.discountCode,
      affiliateCode: affCode,
      slotStart: slot,
      status: "pending",
      statusNote: req.method === "mpesa" && req.phone && !normalizePhoneKE(req.phone) ? "Phone number looked wrong (ignored in demo)." : null,
      createdAt: now,
      paidAt: null,
    });
    c.events.push({ kind: "checkout", productId: product.id, affiliateId: c.affiliates.find((a) => a.code === affCode)?.id ?? null, at: now });
    save(db);
    const orderUrl = `/order/${reference}?k=${accessKey}&local=1`;
    if (q.total === 0) {
      await this.mockComplete(reference, accessKey);
      return { status: "free", reference, orderUrl };
    }
    return { status: "mock", reference, orderUrl, accessKey };
  }

  private find(db: LocalDb, reference: string, key: string): [LocalCreator, LocalOrder] {
    for (const c of Object.values(db.creators)) {
      const o = c.orders.find((x) => x.reference === reference);
      if (o && o.accessKey === key) return [c, o];
    }
    throw new ApiError("Order not found on this device.", 404, "not_found");
  }

  async mockComplete(reference: string, key: string) {
    await delay(400);
    const db = load();
    const [c, o] = this.find(db, reference, key);
    if (o.status === "pending") {
      o.status = "paid" as OrderStatus;
      o.paidAt = Date.now();
      const b = c.bookings.find((x) => x.ref === reference);
      if (b) b.status = "confirmed";
    }
    save(db);
  }

  async order(reference: string, key: string): Promise<OrderView> {
    const db = load();
    const [c, o] = this.find(db, reference, key);
    const p = c.store.products.find((x) => x.id === o.productId);
    const deliverables: Deliverable[] = [];
    if (o.status === "paid" && p) {
      const s = p.secret;
      if (p.type === "download") deliverables.push({ kind: "download", title: s.fileName || p.title, url: s.fileUrl, note: s.fileUrl ? undefined : "The creator will send your file to your email." });
      if (p.type === "coaching")
        deliverables.push({ kind: "booking", title: p.title, slotStart: o.slotStart ?? undefined, durationMin: p.coaching?.durationMin, url: s.meetingUrl, note: s.meetingUrl ? "Join with this link at your time." : "The creator will email you the call link." });
      if (p.type === "community") deliverables.push({ kind: "community", title: `Join ${p.community?.platform ?? "the community"}`, url: s.inviteUrl });
      if (o.bumpMinor > 0 && p.bump) deliverables.push({ kind: "bump", title: p.bump.title, url: s.bumpFileUrl, note: s.bumpFileUrl ? undefined : "Included: the creator will send it to your email." });
    }
    return {
      reference,
      status: o.status,
      statusNote: o.statusNote,
      product: { title: p?.title ?? o.productTitle, type: p?.type ?? "download", emoji: p?.emoji ?? "✨" },
      store: { username: c.store.username, displayName: c.store.profile.displayName },
      currency: o.currency,
      totalMinor: o.totalMinor,
      buyerEmail: o.buyerEmail,
      deliverables,
    };
  }

  linkUrl(username: string, productId: string) {
    const c = load().creators[username];
    return c?.store.products.find((p) => p.id === productId)?.link?.url ?? "#";
  }
}

