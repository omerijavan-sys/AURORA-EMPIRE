// Receipt / invoice extraction from OCR text: merchant, date, line items, subtotal, tax, total, and expense alerts.
// Heuristic and local, no AI service. Every field can be corrected by the user in the app.

import { cleanLines, detectCurrency, findAmounts, findDates, formatMoney, parseAmount } from "./text.ts";

export interface LineItem {
  description: string;
  qty: number;
  unitPrice: number | null;
  amount: number;
}

export type ExpenseCategory = "Groceries" | "Dining" | "Fuel & Transport" | "Utilities & Bills" | "Health" | "Shopping" | "Office & Business" | "Travel & Lodging" | "Other";

export interface Alert {
  level: "warn" | "risk";
  title: string;
  detail: string;
}

export interface ReceiptData {
  kind: "receipt";
  docType: "receipt" | "invoice";
  merchant: string | null;
  date: string | null;
  currency: string | null;
  items: LineItem[];
  subtotal: number | null;
  tax: number | null;
  tip: number | null;
  discount: number | null;
  total: number | null;
  paymentMethod: string | null;
  invoiceNumber: string | null;
  dueDate: string | null;
  category: ExpenseCategory;
  alerts: Alert[];
}

const TOTAL_RE = /\b(grand\s*total|total\s*(?:due|amount|payable|kes|ksh|usd)?|amount\s*(?:due|payable)|balance\s*due|net\s*payable|to\s*pay|jumla)\b/i;
const SUBTOTAL_RE = /\b(sub[\s-]?total|net\s*amount|total\s*before\s*tax|amount\s*excl)/i;
const TAX_RE = /\b(v\.?a\.?t|tax|gst|hst|sales\s*tax|levy|excise)\b/i;
const TIP_RE = /\b(tip|gratuity|service\s*charge)\b/i;
const DISCOUNT_RE = /\b(discount|promo|coupon|savings|you\s*saved|less)\b/i;
const NON_ITEM_RE =
  /\b(total|sub[\s-]?total|v\.?a\.?t|tax|change|cash|tendered|card|visa|mastercard|m-?pesa|mpesa|paid|payment|balance|rounding|tip|gratuity|service\s*charge|discount|amount\s*due|points|loyalty|till|paybill|ref|receipt\s*no|invoice\s*no|tel|phone|pin|kra|www|thank)\b/i;

const CATEGORY_HINTS: [ExpenseCategory, RegExp][] = [
  ["Fuel & Transport", /\b(fuel|petrol|diesel|unleaded|pump|litre|liter|ltr|shell|total\s*energies|rubis|vivo|uber|bolt|little\s*cab|taxi|matatu|parking|toll|garage)\b/i],
  ["Dining", /\b(restaurant|cafe|café|coffee|java\s*house|kfc|pizza|burger|grill|bar|bistro|table|waiter|server|dine|takeaway|latte|cappuccino|chicken\s*inn)\b/i],
  ["Groceries", /\b(supermarket|naivas|carrefour|quickmart|chandarana|tuskys|grocer|market|milk|bread|eggs|sugar|flour|unga|rice|vegetables|fruit|kg)\b/i],
  ["Utilities & Bills", /\b(kplc|electricity|tokens?|water\s*bill|internet|wifi|airtime|safaricom|airtel|zuku|dstv|gotv|subscription|utility)\b/i],
  ["Health", /\b(pharmacy|chemist|clinic|hospital|medical|tablets|syrup|prescription|dental|lab\s*test)\b/i],
  ["Travel & Lodging", /\b(hotel|lodge|room\s*rate|check[\s-]?in|airline|flight|boarding|booking|sgr|bus\s*ticket)\b/i],
  ["Office & Business", /\b(invoice|consulting|services\s*rendered|printing|stationery|toner|software|license|hosting|office)\b/i],
  ["Shopping", /\b(store|shop|boutique|fashion|electronics|hardware|mall|retail)\b/i],
];

function lastAmount(line: string, allowInt: boolean): number | null {
  const a = findAmounts(line, allowInt);
  return a.length ? a[a.length - 1].value : null;
}

function guessMerchant(lines: string[]): string | null {
  for (const l of lines.slice(0, 6)) {
    const letters = l.replace(/[^A-Za-z]/g, "");
    if (letters.length < 3) continue;
    if (/\b(receipt|invoice|tax\s*invoice|cash\s*sale|welcome|tel|phone|p\.?o\.?\s*box|www\.|@|pin|vat\s*no|date|time)\b/i.test(l)) continue;
    if (findDates(l).length || findAmounts(l).length) continue;
    return l.replace(/[^\w&'. -]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  }
  return null;
}

function parseItem(line: string): LineItem | null {
  if (NON_ITEM_RE.test(line)) return null;
  const amounts = findAmounts(line);
  if (!amounts.length) return null;
  const last = amounts[amounts.length - 1];
  let desc = line.slice(0, amounts[0].index).replace(/[\s:*.\-@x×]+$/i, "").trim();
  let qty = 1;
  let unit: number | null = null;
  // "2 x Milk 1L", "2 @ 60.00", "Milk 1L 2 x 60.00 120.00"
  const qtyLead = desc.match(/^(\d{1,3})\s*[x×*@]\s*(.+)$/i) ?? desc.match(/^(\d{1,3})\s+(?=[A-Za-z])(.+)$/);
  if (qtyLead) {
    qty = Number(qtyLead[1]);
    desc = qtyLead[2].trim();
  }
  const qtyMid = line.match(/(\d{1,3}(?:\.\d+)?)\s*[x×@]\s*(\d[\d,]*[.,]\d{2})/i);
  if (qtyMid) {
    qty = Number(qtyMid[1]);
    unit = parseAmount(qtyMid[2]);
    desc = line.slice(0, qtyMid.index).replace(/[\s:*.\-]+$/, "").trim() || desc;
  } else if (amounts.length >= 2 && qty > 1) {
    unit = amounts[amounts.length - 2].value;
  }
  desc = desc.replace(/^[^A-Za-z0-9]+/, "").trim();
  if (!/[A-Za-z]{2,}/.test(desc)) return null;
  if (unit === null && qty > 1) unit = Math.round((last.value / qty) * 100) / 100;
  return { description: desc.slice(0, 80), qty, unitPrice: unit, amount: last.value };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function extractReceipt(text: string, now: Date = new Date()): ReceiptData {
  const lines = cleanLines(text);
  const currency = detectCurrency(text);
  const isInvoice = /\b(invoice|bill\s*to|due\s*date|invoice\s*(?:no|number|#))\b/i.test(text);

  let total: number | null = null;
  let totalRank = -1;
  let subtotal: number | null = null;
  let tax: number | null = null;
  let tip: number | null = null;
  let discount: number | null = null;
  const items: LineItem[] = [];
  let itemsEnded = false;

  lines.forEach((line, i) => {
    // A label alone on its line with the amount on the next one is common on narrow receipts.
    const amountOf = (allowInt: boolean) => lastAmount(line, allowInt) ?? (i + 1 < lines.length && !/[A-Za-z]{3,}/.test(lines[i + 1]) ? lastAmount(lines[i + 1], allowInt) : null);
    if (SUBTOTAL_RE.test(line)) {
      subtotal = amountOf(true) ?? subtotal;
      itemsEnded = true;
      return;
    }
    if (TOTAL_RE.test(line) && !/\b(items?|qty|quantity|savings|tax)\b.*total|total\s*(items|qty)/i.test(line)) {
      const v = amountOf(true);
      if (v !== null && v > 0) {
        const rank = /grand|due|payable|balance|to\s*pay/i.test(line) ? 3 : /total/i.test(line) ? 2 : 1;
        if (rank > totalRank || (rank === totalRank && v >= (total ?? 0))) {
          total = v;
          totalRank = rank;
        }
      }
      itemsEnded = true;
      return;
    }
    if (TAX_RE.test(line) && !/\b(pin|no\.?|number|reg)\b/i.test(line)) {
      const a = findAmounts(line, true).filter((x) => !line.slice(x.index + x.raw.length).startsWith("%"));
      if (a.length) tax = round2((tax ?? 0) + a[a.length - 1].value);
      return;
    }
    if (TIP_RE.test(line)) {
      tip = amountOf(true) ?? tip;
      return;
    }
    if (DISCOUNT_RE.test(line)) {
      const v = amountOf(false);
      if (v !== null) discount = round2((discount ?? 0) + Math.abs(v));
      return;
    }
    if (!itemsEnded) {
      const item = parseItem(line);
      if (item) items.push(item);
    }
  });

  // No labelled total: the largest amount on the page is the best guess.
  if (total === null) {
    const all = lines.flatMap((l) => findAmounts(l).map((a) => a.value)).filter((v) => v > 0);
    if (all.length) total = Math.max(...all);
  }

  const dates = findDates(text);
  const dueLine = lines.find((l) => /\b(due\s*date|pay\s*by|payment\s*due)\b/i.test(l));
  const dueDate = dueLine ? (findDates(dueLine)[0]?.iso ?? null) : null;
  const date = dates.find((d) => d.iso !== dueDate)?.iso ?? dates[0]?.iso ?? null;

  // Most specific method wins: "CASH SALE" headers appear on receipts paid by M-PESA or card too.
  const methods: [RegExp, string][] = [
    [/\bm-?pesa\b/i, "M-PESA"], [/\bairtel\s*money\b/i, "Airtel Money"], [/\bvisa\b/i, "Visa"], [/\bmastercard\b/i, "Mastercard"],
    [/\bamex\b/i, "Amex"], [/\bpaypal\b/i, "PayPal"], [/\bbank\s*transfer\b|\beft\b/i, "Bank transfer"], [/\bcheque\b/i, "Cheque"],
    [/\b(?:debit|credit)?\s*card\b/i, "Card"], [/\bcash\b(?!\s*sale)/i, "Cash"],
  ];
  const pay = methods.find(([re]) => re.test(text))?.[1] ?? null;
  const inv = text.match(/\b(?:invoice|inv|receipt|bill)\s*(?:no\.?|number|#|num)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,20})/i);

  let category: ExpenseCategory = "Other";
  for (const [c, re] of CATEGORY_HINTS)
    if (re.test(text)) {
      category = c;
      break;
    }

  const result: ReceiptData = {
    kind: "receipt",
    docType: isInvoice ? "invoice" : "receipt",
    merchant: guessMerchant(lines),
    date,
    currency,
    items,
    subtotal,
    tax,
    tip,
    discount,
    total,
    paymentMethod: pay,
    invoiceNumber: inv?.[1] ?? null,
    dueDate,
    category,
    alerts: [],
  };
  result.alerts = receiptAlerts(result, now);
  return result;
}

/** Expense checks shown in crimson/gold: arithmetic that doesn't add up, duplicates, steep charges, odd dates. */
export function receiptAlerts(r: Omit<ReceiptData, "alerts">, now: Date = new Date()): Alert[] {
  const alerts: Alert[] = [];
  const money = (v: number) => formatMoney(v, r.currency);
  if (r.total === null) alerts.push({ level: "warn", title: "No total found", detail: "Check the scan, or type the total so it counts in your expenses." });

  const itemsSum = round2(r.items.reduce((s, it) => s + it.amount, 0));
  if (r.items.length >= 2 && r.total !== null) {
    // Items should add up to the subtotal, or to the total when there is no subtotal (allowing for tip and discount,
    // and for tax either included in the prices or added on top).
    const target = r.subtotal ?? r.total;
    const tolerance = Math.max(1, target * 0.01);
    const withExtras = round2(itemsSum + (r.subtotal === null ? (r.tip ?? 0) - (r.discount ?? 0) : 0));
    const ok = Math.abs(withExtras - target) <= tolerance || (r.subtotal === null && Math.abs(withExtras + (r.tax ?? 0) - target) <= tolerance);
    if (!ok)
      alerts.push({
        level: "risk",
        title: "Items don't add up",
        detail: `The items come to ${money(itemsSum)} but the ${r.subtotal !== null ? "subtotal" : "total"} says ${money(target)}. You may have been overcharged, or the scan missed a line.`,
      });
  }
  if (r.subtotal !== null && r.total !== null) {
    const expected = round2(r.subtotal + (r.tax ?? 0) + (r.tip ?? 0) - (r.discount ?? 0));
    // Many receipts show VAT already included in the subtotal, so accept either way of counting it.
    const alt = round2(r.subtotal + (r.tip ?? 0) - (r.discount ?? 0));
    if (Math.abs(expected - r.total) > Math.max(1, r.total * 0.01) && Math.abs(alt - r.total) > Math.max(1, r.total * 0.01))
      alerts.push({ level: "risk", title: "Total doesn't match", detail: `Subtotal, tax and extras come to ${money(expected)}, but the total charged is ${money(r.total)}.` });
  }

  const seen = new Map<string, number>();
  for (const it of r.items) {
    const k = `${it.description.toLowerCase()}|${it.amount}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  for (const [k, n] of seen)
    if (n > 1) alerts.push({ level: "warn", title: "Possible double charge", detail: `"${k.split("|")[0]}" appears ${n} times at the same price. Check that you bought it ${n} times.` });

  const base = r.subtotal ?? (r.total !== null ? r.total - (r.tax ?? 0) : null);
  if (r.tax !== null && base && base > 0) {
    const rate = r.tax / base;
    if (rate > 0.2) alerts.push({ level: "warn", title: "High tax", detail: `Tax is ${(rate * 100).toFixed(1)}% of the amount. Standard VAT in Kenya is 16%.` });
  }
  if (r.tip !== null && base && base > 0 && r.tip / base > 0.15)
    alerts.push({ level: "warn", title: "Steep service charge", detail: `A tip or service charge of ${money(r.tip)} is ${((r.tip / base) * 100).toFixed(0)}% of the bill.` });

  if (r.date) {
    const d = Date.parse(r.date + "T00:00:00Z");
    if (d > now.getTime() + 2 * 86_400_000) alerts.push({ level: "warn", title: "Date is in the future", detail: `The receipt is dated ${r.date}. The scan may have misread it.` });
  }
  if (r.dueDate) {
    const days = Math.round((Date.parse(r.dueDate + "T00:00:00Z") - now.getTime()) / 86_400_000);
    if (days < 0) alerts.push({ level: "risk", title: "Payment overdue", detail: `This invoice was due on ${r.dueDate}. Late fees may apply.` });
    else if (days <= 7) alerts.push({ level: "warn", title: `Due in ${days} day${days === 1 ? "" : "s"}`, detail: `Pay by ${r.dueDate} to avoid late fees.` });
  }
  return alerts;
}
