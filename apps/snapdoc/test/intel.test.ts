import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, classify } from "../src/lib/intel/classify.ts";
import type { ContractData } from "../src/lib/intel/contract.ts";
import type { ReceiptData } from "../src/lib/intel/receipt.ts";
import { findAmounts, findDates, parseAmount } from "../src/lib/intel/text.ts";
import { INVOICE, LEASE, NOTICE, RECEIPT, RECEIPT_BAD } from "./fixtures.ts";

const NOW = new Date(Date.UTC(2026, 11, 10));

test("amounts survive OCR formats", () => {
  assert.equal(parseAmount("1,234.50"), 1234.5);
  assert.equal(parseAmount("1.234,50"), 1234.5);
  assert.equal(parseAmount("(12.00)"), -12);
  assert.equal(parseAmount("1O5.00"), 105);
  assert.equal(parseAmount("abc"), null);
  assert.deepEqual(findAmounts("Time 14:32 Bread 65.00").map((a) => a.value), [65]);
});

test("dates: day-first numeric, ISO, and written months", () => {
  assert.deepEqual(findDates("08/12/2026").map((d) => d.iso), ["2026-12-08"]);
  assert.deepEqual(findDates("12/31/2026").map((d) => d.iso), ["2026-12-31"]);
  assert.deepEqual(findDates("on 2026-01-05 and 1 December 2026 or Dec 3, 2026").map((d) => d.iso), ["2026-01-05", "2026-12-01", "2026-12-03"]);
  assert.deepEqual(findDates("the 5th day of each month").length, 0);
});

test("classifies receipts, invoices, contracts and notices", () => {
  assert.equal(classify(RECEIPT).kind, "receipt");
  assert.equal(classify(RECEIPT_BAD).kind, "receipt");
  assert.equal(classify(INVOICE).kind, "receipt");
  assert.equal(classify(LEASE).kind, "contract");
  assert.equal(classify(NOTICE).kind, "contract");
  assert.equal(classify("Shopping list\nmilk\nbread\ncall mum").kind, "general");
});

test("receipt: merchant, date, items, totals, category", () => {
  const r = analyze(RECEIPT, undefined, NOW) as ReceiptData;
  assert.equal(r.merchant, "NAIVAS SUPERMARKET");
  assert.equal(r.date, "2026-12-08");
  assert.equal(r.currency, "KES");
  assert.equal(r.total, 935);
  assert.equal(r.subtotal, 935);
  assert.equal(r.tax, 129);
  assert.equal(r.paymentMethod, "M-PESA");
  assert.equal(r.category, "Groceries");
  assert.deepEqual(r.items.map((i) => [i.description, i.qty, i.amount]), [["Fresh Milk 500ml", 2, 130], ["Bread White 400g", 1, 65], ["Sugar 2kg", 1, 290], ["Eggs Tray", 1, 450]]);
  assert.deepEqual(r.alerts.filter((a) => a.level === "risk"), [], JSON.stringify(r.alerts));
});

test("receipt alerts: duplicates, steep service charge, mismatch", () => {
  const r = analyze(RECEIPT_BAD, "receipt", NOW) as ReceiptData;
  assert.equal(r.total, 1990);
  assert.equal(r.tip, 400);
  assert.equal(r.category, "Dining");
  const titles = r.alerts.map((a) => a.title);
  assert.ok(titles.includes("Possible double charge"), titles.join());
  assert.ok(titles.includes("Steep service charge"), titles.join());
  assert.ok(!titles.includes("Items don't add up"), titles.join());
  const off = analyze(RECEIPT_BAD.replace("1,990.00", "2,490.00"), "receipt", NOW) as ReceiptData;
  assert.ok(off.alerts.some((a) => a.title === "Items don't add up"));
});

test("invoice: number, due date soon, totals", () => {
  const r = analyze(INVOICE, undefined, NOW) as ReceiptData;
  assert.equal(r.docType, "invoice");
  assert.equal(r.invoiceNumber, "INV-2041");
  assert.equal(r.date, "2026-12-01");
  assert.equal(r.dueDate, "2026-12-15");
  assert.equal(r.total, 15660);
  assert.equal(r.items.length, 2);
  assert.ok(r.alerts.some((a) => a.title.startsWith("Due in 5 days")), JSON.stringify(r.alerts));
  assert.ok(!r.alerts.some((a) => a.level === "risk"), JSON.stringify(r.alerts));
});

test("contract: parties, obligations, deadlines, fees, red flags", () => {
  const c = analyze(LEASE, undefined, NOW) as ContractData;
  assert.equal(c.docType, "contract");
  assert.equal(c.title, "RESIDENTIAL TENANCY AGREEMENT");
  assert.deepEqual(c.parties.slice(0, 2), ["Jane Wanjiku", "John Otieno"]);
  const ids = c.redFlags.map((f) => f.id);
  for (const id of ["auto-renew", "terminate-discretion", "indemnity", "unilateral-change", "non-refundable", "penalty", "interest"]) assert.ok(ids.includes(id), `${id} missing from ${ids}`);
  assert.equal(c.redFlags[0].severity, "high");
  assert.ok(c.obligations.some((o) => /^The Tenant must pay rent/.test(o.plain)), c.obligations.map((o) => o.plain).join("\n"));
  assert.ok(c.fees.some((f) => f.amount === 25000));
  assert.ok(c.fees.some((f) => f.amount === 50000));
  assert.ok(c.deadlines.some((d) => d.date === "2027-01-01"));
  assert.ok(c.deadlines.some((d) => d.period === "60 days"), JSON.stringify(c.deadlines.map((d) => d.period)));
  assert.ok(c.riskScore >= 70);
  assert.match(c.summary, /lease or tenancy agreement/);
});

test("notice: deadline period, legal threat, interest", () => {
  const c = analyze(NOTICE, undefined, NOW) as ContractData;
  assert.equal(c.docType, "notice");
  assert.ok(c.deadlines.some((d) => d.period === "14 days"));
  const ids = c.redFlags.map((f) => f.id);
  assert.ok(ids.includes("legal-action") && ids.includes("interest"), ids.join());
  assert.ok(c.fees.some((f) => f.amount === 48500));
});

test("OCR line breaks and normal end-of-lease wording don't confuse the analysis", () => {
  const c = analyze(LEASE.replace("and John Otieno", "and John\nOtieno"), "contract", NOW) as ContractData;
  assert.equal(c.parties[1], "John Otieno");
  assert.ok(!c.redFlags.some((f) => f.id === "eviction"), "vacating at the end of a lease is not an eviction");
  const n = analyze("NOTICE TO VACATE\nYou are hereby required to vacate the premises within 14 days, failing which eviction proceedings will follow.", "contract", NOW) as ContractData;
  assert.ok(n.redFlags.some((f) => f.id === "eviction"));
});
