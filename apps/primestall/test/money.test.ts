import assert from "node:assert/strict";
import { test } from "node:test";
import { discountProblem, formatMoney, parseMoney, priceOrder } from "../lib/money.ts";
import type { Discount } from "../lib/types.ts";

const pct = (bps: number): Discount => ({ id: "d1", code: "X", kind: "percent", value: bps, productId: null, maxUses: null, expiresAt: null, active: true });

test("the split always adds up to the total, in integers", () => {
  for (let price = 0; price <= 500_000; price += 1_337) {
    for (const feeBps of [0, 250, 500, 999]) {
      for (const affiliateBps of [0, 1_000, 3_333]) {
        const q = priceOrder({ currency: "KES", priceMinor: price, bumpMinor: price % 3 ? 30_000 : 0, discount: price % 2 ? pct(1_500) : null, feeBps, affiliateBps });
        assert.equal(q.platformFee + q.affiliate + q.creatorNet, q.total);
        for (const v of Object.values(q)) if (typeof v === "number") assert.ok(Number.isSafeInteger(v) && v >= 0);
      }
    }
  }
});

test("discount applies to the product only, bump is added after", () => {
  const q = priceOrder({ currency: "KES", priceMinor: 150_000, bumpMinor: 30_000, discount: pct(2_000), feeBps: 500, affiliateBps: 1_000 });
  assert.deepEqual(q, { currency: "KES", subtotal: 150_000, discount: 30_000, bump: 30_000, total: 150_000, platformFee: 7_500, affiliate: 15_000, creatorNet: 127_500 });
});

test("fixed discounts never go below zero; fee rounds half up", () => {
  const amt: Discount = { ...pct(0), kind: "amount", value: 999_999 };
  assert.equal(priceOrder({ currency: "KES", priceMinor: 5_000, bumpMinor: 0, discount: amt, feeBps: 500, affiliateBps: 0 }).total, 0);
  assert.equal(priceOrder({ currency: "KES", priceMinor: 10, bumpMinor: 0, discount: null, feeBps: 500, affiliateBps: 0 }).platformFee, 1); // 0.5 → 1
  assert.equal(priceOrder({ currency: "KES", priceMinor: 9, bumpMinor: 0, discount: null, feeBps: 500, affiliateBps: 0 }).platformFee, 0); // 0.45 → 0
});

test("rejects floats and absurd rates", () => {
  assert.throws(() => priceOrder({ currency: "KES", priceMinor: 10.5, bumpMinor: 0, discount: null, feeBps: 500, affiliateBps: 0 }));
  assert.throws(() => priceOrder({ currency: "KES", priceMinor: 100, bumpMinor: 0, discount: null, feeBps: 9_000, affiliateBps: 0 }));
});

test("money parsing and formatting", () => {
  assert.equal(parseMoney("1,500"), 150_000);
  assert.equal(parseMoney("1500.5"), 150_050);
  assert.equal(parseMoney("0.07"), 7);
  assert.equal(parseMoney("1e3"), null);
  assert.equal(parseMoney("-5"), null);
  assert.equal(formatMoney(150_000), "KES 1,500");
  assert.equal(formatMoney(150_050, "USD"), "USD 1,500.50");
});

test("discount rules", () => {
  const now = Date.now();
  assert.equal(discountProblem(pct(1000), "p", now, 0), null);
  assert.match(discountProblem({ ...pct(1000), active: false }, "p", now, 0)!, /valid/);
  assert.match(discountProblem({ ...pct(1000), productId: "q" }, "p", now, 0)!, /different product/);
  assert.match(discountProblem({ ...pct(1000), expiresAt: now - 1 }, "p", now, 0)!, /expired/);
  assert.match(discountProblem({ ...pct(1000), maxUses: 2 }, "p", now, 2)!, /fully used/);
});
