// End-to-end money flow against a real SQLite (schema.sql) and a fake api.paystack.co.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { beforeEach, test } from "node:test";
import { completeMockPayment, download, handlePaystackWebhook, initializeCheckout, orderView } from "../lib/server/checkout.ts";
import type { Env } from "../lib/server/env.ts";
import { createAffiliate } from "../lib/server/insights.ts";
import { authCreator, createCreator, saveStore } from "../lib/server/stores.ts";
import { generateSlots } from "../lib/slots.ts";
import { testDb } from "./d1.ts";

const SECRET = "sk_test_unit";
const ORIGIN = "https://shop.test";

type Tx = { status: string; amount: number; currency: string; reference?: string };
let db: ReturnType<typeof testDb>;
let calls: { url: string; body: Record<string, unknown> | null }[];
let paystackTx: Map<string, Tx>;

const fakeFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, body });
  const ok = (data: unknown) => new Response(JSON.stringify({ status: true, message: "ok", data }), { status: 200 });
  if (url.endsWith("/transaction/initialize")) return ok({ authorization_url: "https://checkout.paystack.com/abc", access_code: "abc", reference: body.reference });
  if (url.endsWith("/charge")) return ok({ status: "pay_offline", reference: body.reference, display_text: "Enter your PIN" });
  const m = /\/transaction\/verify\/(\w+)$/.exec(url);
  if (m) {
    const tx = paystackTx.get(m[1]);
    if (!tx) return new Response(JSON.stringify({ status: false, message: "Transaction reference not found" }), { status: 400 });
    return ok({ id: 991, status: tx.status, reference: tx.reference ?? m[1], amount: tx.amount, currency: tx.currency, channel: "mobile_money", paid_at: "2026-12-10T10:00:00Z" });
  }
  return new Response("{}", { status: 404 });
};

const live: Env = { PAYSTACK_SECRET_KEY: SECRET, PLATFORM_FEE_BPS: "500", DOWNLOAD_SECRET: "x".repeat(32) };
const mock: Env = { PLATFORM_FEE_BPS: "500" };
const sign = (body: string) => createHmac("sha512", SECRET).update(body).digest("hex");
const status = (ref: string) => (db.raw.prepare("SELECT status, status_note FROM orders WHERE reference = ?").get(ref) as { status: string; status_note: string | null });

async function seed() {
  const { token } = await createCreator(db, "amani", "Amani");
  const c = await authCreator(db, token);
  await saveStore(db, c, {
    currency: "KES",
    profile: { displayName: "Amani", affiliateBps: 2000 },
    products: [
      { id: "p_presets1", type: "download", title: "Presets", priceMinor: 150_000, bump: { title: "VIP", description: "", priceMinor: 30_000 }, secret: { fileUrl: "https://files.test/presets.zip", bumpFileUrl: "https://files.test/vip.zip" } },
      { id: "p_coach001", type: "coaching", title: "Call", priceMinor: 450_000, coaching: { durationMin: 30, days: [0, 1, 2, 3, 4, 5, 6], startHour: 0, endHour: 24, tzOffsetMin: 180, leadHours: 0, horizonDays: 2 }, secret: { meetingUrl: "https://meet.test/x" } },
      { id: "p_freebie1", type: "download", title: "Free guide", priceMinor: 0, secret: { fileUrl: "https://files.test/guide.pdf" } },
    ],
    discounts: [{ id: "d_once0001", code: "ONCE", kind: "amount", value: 50_000, maxUses: 1 }],
  });
  return { token, c: await authCreator(db, token) };
}

beforeEach(() => {
  db = testDb();
  calls = [];
  paystackTx = new Map();
});

const buy = (env: Env, extra: Record<string, unknown> = {}) =>
  initializeCheckout(env, db, { username: "amani", productId: "p_presets1", email: "buyer@test.ke", method: "card", ...extra }, ORIGIN, { fetch: fakeFetch });

test("the order is priced from D1 and Paystack is asked for exactly that amount", async () => {
  await seed();
  const r = await buy(live, { bump: true });
  assert.equal(r.status, "redirect");
  const init = calls.find((c) => c.url.endsWith("/transaction/initialize"))!;
  assert.equal(init.body!.amount, 180_000);
  assert.equal(init.body!.currency, "KES");
  assert.equal(init.body!.reference, r.reference);
  assert.equal(status(r.reference).status, "pending");
});

test("a client-sent price is ignored", async () => {
  await seed();
  const r = await buy(live, { priceMinor: 1, total: 1, amount: 1 });
  assert.equal(calls.find((c) => c.url.endsWith("/transaction/initialize"))!.body!.amount, 150_000);
  assert.ok(r.reference);
});

test("webhook: valid signature + verify API success with the right amount → paid, files unlock", async () => {
  await seed();
  const r = await buy(live);
  paystackTx.set(r.reference, { status: "success", amount: 150_000, currency: "KES" });
  // The payload's amount is deliberately wrong: it must not matter, only the verify API's answer does.
  const body = JSON.stringify({ event: "charge.success", data: { id: 991, reference: r.reference, amount: 1, currency: "KES" } });
  const [code] = await handlePaystackWebhook(live, db, body, sign(body), { fetch: fakeFetch });
  assert.equal(code, 200);
  assert.equal(status(r.reference).status, "paid");
  const key = new URL(r.orderUrl).searchParams.get("k");
  const view = await orderView(live, db, r.reference, key, ORIGIN, { fetch: fakeFetch });
  assert.equal(view.deliverables.length, 1);
  const res = await download(live, db, view.deliverables[0].url!.split("/api/download/")[1]);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "https://files.test/presets.zip");
});

test("webhook payload claiming success is NOT trusted when Paystack's verify disagrees", async () => {
  await seed();
  const r = await buy(live);
  paystackTx.set(r.reference, { status: "failed", amount: 150_000, currency: "KES" });
  const body = JSON.stringify({ event: "charge.success", data: { id: 1, reference: r.reference, amount: 150_000, currency: "KES", status: "success" } });
  await handlePaystackWebhook(live, db, body, sign(body), { fetch: fakeFetch });
  assert.equal(status(r.reference).status, "failed");
});

test("underpayment is flagged and unlocks nothing", async () => {
  await seed();
  const r = await buy(live);
  paystackTx.set(r.reference, { status: "success", amount: 100, currency: "KES" });
  const body = JSON.stringify({ event: "charge.success", data: { id: 2, reference: r.reference } });
  await handlePaystackWebhook(live, db, body, sign(body), { fetch: fakeFetch });
  const s = status(r.reference);
  assert.equal(s.status, "flagged");
  assert.match(s.status_note!, /amount 100/);
  const view = await orderView(live, db, r.reference, new URL(r.orderUrl).searchParams.get("k"), ORIGIN, { fetch: fakeFetch });
  assert.equal(view.deliverables.length, 0);
});

test("wrong currency is flagged", async () => {
  await seed();
  const r = await buy(live);
  paystackTx.set(r.reference, { status: "success", amount: 150_000, currency: "NGN" });
  const body = JSON.stringify({ event: "charge.success", data: { id: 3, reference: r.reference } });
  await handlePaystackWebhook(live, db, body, sign(body), { fetch: fakeFetch });
  assert.equal(status(r.reference).status, "flagged");
});

test("bad or missing signatures change nothing", async () => {
  await seed();
  const r = await buy(live);
  paystackTx.set(r.reference, { status: "success", amount: 150_000, currency: "KES" });
  const body = JSON.stringify({ event: "charge.success", data: { id: 4, reference: r.reference } });
  assert.equal((await handlePaystackWebhook(live, db, body, "0".repeat(128), { fetch: fakeFetch }))[0], 401);
  assert.equal((await handlePaystackWebhook(live, db, body, null, { fetch: fakeFetch }))[0], 401);
  assert.equal((await handlePaystackWebhook(live, db, body + " ", sign(body), { fetch: fakeFetch }))[0], 401);
  assert.equal(status(r.reference).status, "pending");
  assert.equal(calls.filter((c) => c.url.includes("/verify/")).length, 0);
});

test("duplicate webhooks are idempotent", async () => {
  await seed();
  const r = await buy(live);
  paystackTx.set(r.reference, { status: "success", amount: 150_000, currency: "KES" });
  const body = JSON.stringify({ event: "charge.success", data: { id: 5, reference: r.reference } });
  const first = await handlePaystackWebhook(live, db, body, sign(body), { fetch: fakeFetch });
  const paidAt = (db.raw.prepare("SELECT paid_at FROM orders WHERE reference = ?").get(r.reference) as { paid_at: number }).paid_at;
  const second = await handlePaystackWebhook(live, db, body, sign(body), { fetch: fakeFetch });
  assert.deepEqual(first, [200, { ok: true }]);
  assert.deepEqual(second, [200, { ok: true, duplicate: true }]);
  assert.equal((db.raw.prepare("SELECT paid_at FROM orders WHERE reference = ?").get(r.reference) as { paid_at: number }).paid_at, paidAt);
  assert.equal(calls.filter((c) => c.url.includes("/verify/")).length, 1);
});

test("M-Pesa STK push goes to /charge with the normalised phone and the platform's split", async () => {
  const { c } = await seed();
  db.raw.prepare("UPDATE creators SET subaccount = 'ACCT_creator' WHERE id = ?").run(c.id);
  const aff = await createAffiliate(live, db, c, { name: "Brian", commissionBps: 1000 });
  const r = await buy(live, { method: "mpesa", phone: "0712 345 678", ref: aff.code });
  assert.equal(r.status, "stk");
  const charge = calls.find((x) => x.url.endsWith("/charge"))!.body!;
  assert.deepEqual(charge.mobile_money, { phone: "+254712345678", provider: "mpesa" });
  assert.equal(charge.amount, 150_000);
  assert.equal(charge.subaccount, "ACCT_creator");
  assert.equal(charge.transaction_charge, 7_500 + 15_000); // 5% fee + 10% commission stay with the platform
  assert.equal(charge.bearer, "subaccount");
  await assert.rejects(buy(live, { method: "mpesa", phone: "12345" }), /M-Pesa number/);
});

test("self-referral earns no commission", async () => {
  const { c } = await seed();
  const aff = await createAffiliate(live, db, c, { name: "Me", email: "buyer@test.ke", commissionBps: 3000 });
  const r = await buy(live, { ref: aff.code });
  const row = db.raw.prepare("SELECT affiliate_minor, affiliate_id FROM orders WHERE reference = ?").get(r.reference) as { affiliate_minor: number; affiliate_id: string | null };
  assert.equal(row.affiliate_minor, 0);
  assert.equal(row.affiliate_id, null);
});

test("discount max uses counts paid orders", async () => {
  await seed();
  const a = await buy(mock, { discountCode: "once" });
  await completeMockPayment(mock, db, a.reference, new URL(a.orderUrl).searchParams.get("k"));
  await assert.rejects(buy(mock, { discountCode: "ONCE" }), /fully used/);
});

test("a coaching slot can't be sold twice", async () => {
  await seed();
  const slot = generateSlots({ durationMin: 30, days: [0, 1, 2, 3, 4, 5, 6], startHour: 0, endHour: 24, tzOffsetMin: 180, leadHours: 0, horizonDays: 2 }, Date.now())[0].slots[3];
  const a = await buy(mock, { productId: "p_coach001", slotStart: slot });
  await assert.rejects(buy(mock, { productId: "p_coach001", slotStart: slot }), /just booked/);
  await assert.rejects(buy(mock, { productId: "p_coach001", slotStart: slot + 1 }), /available time/);
  await completeMockPayment(mock, db, a.reference, new URL(a.orderUrl).searchParams.get("k"));
  assert.equal((db.raw.prepare("SELECT status FROM bookings WHERE order_ref = ?").get(a.reference) as { status: string }).status, "confirmed");
});

test("mock payments are refused once a Paystack key is set", async () => {
  await seed();
  const a = await buy(mock);
  assert.equal(a.status, "mock");
  await assert.rejects(completeMockPayment(live, db, a.reference, new URL(a.orderUrl).searchParams.get("k")), /Mock payments are off/);
  await assert.rejects(completeMockPayment(mock, db, a.reference, "wrong-key"), /not found/);
  assert.equal(status(a.reference).status, "pending");
});

test("the order page needs the buyer's access key", async () => {
  await seed();
  const a = await buy(mock);
  await assert.rejects(orderView(mock, db, a.reference, "nope", ORIGIN), /not found/);
  await assert.rejects(orderView(mock, db, a.reference, null, ORIGIN), /not found/);
});

test("free products complete without Paystack", async () => {
  await seed();
  const r = await buy(live, { productId: "p_freebie1" });
  assert.equal(r.status, "free");
  assert.equal(status(r.reference).status, "paid");
  assert.equal(calls.length, 0);
});

test("download links stop working when expired or for unpaid orders", async () => {
  await seed();
  const r = await buy(mock, { bump: true });
  await completeMockPayment(mock, db, r.reference, new URL(r.orderUrl).searchParams.get("k"));
  const view = await orderView(mock, db, r.reference, new URL(r.orderUrl).searchParams.get("k"), ORIGIN);
  assert.equal(view.deliverables.length, 2);
  const token = view.deliverables[1].url!.split("/api/download/")[1];
  assert.equal((await download(mock, db, token)).headers.get("location"), "https://files.test/vip.zip");
  await assert.rejects(download(mock, db, token, { now: () => Date.now() + 25 * 3_600_000 }), /expired/);
});

test("public store never exposes secret links", async () => {
  await seed();
  const { publicStore } = await import("../lib/server/stores.ts");
  const s = JSON.stringify(await publicStore(db, "amani"));
  assert.doesNotMatch(s, /files\.test|meet\.test|secret/);
});
