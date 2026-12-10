// Expense CSV export: one row per receipt/invoice in the vault, ready for Excel, Google Sheets or an accountant.

import type { ReceiptData } from "../intel/receipt.ts";
import type { DocRecord, Expense } from "./types.ts";

/** The expense a document represents, if it is a receipt or invoice with a total. */
export function expenseOf(doc: Pick<DocRecord, "insights" | "createdAt" | "title">): Expense | null {
  const r = doc.insights;
  if (!r || r.kind !== "receipt" || r.total === null) return null;
  return {
    amount: r.total,
    currency: r.currency,
    date: r.date ?? new Date(doc.createdAt).toISOString().slice(0, 10),
    merchant: r.merchant ?? doc.title,
    category: r.category,
  };
}

/** RFC 4180 field: quoted when needed, and formula-looking text neutralised so spreadsheets don't execute it. */
export function csvField(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_HEADER = ["Date", "Merchant", "Category", "Type", "Amount", "Currency", "Tax", "Payment method", "Invoice number", "Due date", "Items", "Alerts", "Document"];

export function expensesCsv(docs: DocRecord[]): string {
  const rows = docs
    .filter((d) => d.insights?.kind === "receipt" && expenseOf(d))
    .map((d) => ({ d, r: d.insights as ReceiptData, e: expenseOf(d)! }))
    .sort((a, b) => (a.e.date ?? "").localeCompare(b.e.date ?? ""));
  const lines = [CSV_HEADER.map(csvField).join(",")];
  for (const { d, r, e } of rows)
    lines.push(
      [
        e.date,
        e.merchant,
        e.category,
        r.docType,
        e.amount.toFixed(2),
        e.currency ?? "",
        r.tax !== null ? r.tax.toFixed(2) : "",
        r.paymentMethod ?? "",
        r.invoiceNumber ?? "",
        r.dueDate ?? "",
        r.items.map((i) => `${i.qty > 1 ? `${i.qty} x ` : ""}${i.description} ${i.amount.toFixed(2)}`).join("; "),
        r.alerts.map((a) => a.title).join("; "),
        d.title,
      ]
        .map(csvField)
        .join(","),
    );
  // BOM so Excel opens UTF-8 (KSh, €, accents) correctly.
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export interface SpendSummary {
  currency: string | null;
  total: number;
  count: number;
  byCategory: { category: string; total: number }[];
  thisMonth: number;
}

/** Totals per currency (amounts in different currencies are never added together). */
export function spendSummary(docs: DocRecord[], now: Date = new Date()): SpendSummary[] {
  const month = now.toISOString().slice(0, 7);
  const by = new Map<string, SpendSummary & { cats: Map<string, number> }>();
  for (const d of docs) {
    const e = expenseOf(d);
    if (!e) continue;
    const k = e.currency ?? "";
    const s = by.get(k) ?? { currency: e.currency, total: 0, count: 0, byCategory: [], thisMonth: 0, cats: new Map() };
    s.total += e.amount;
    s.count++;
    if ((e.date ?? "").startsWith(month)) s.thisMonth += e.amount;
    s.cats.set(e.category, (s.cats.get(e.category) ?? 0) + e.amount);
    by.set(k, s);
  }
  return [...by.values()]
    .map(({ cats, ...s }) => ({ ...s, total: Math.round(s.total * 100) / 100, thisMonth: Math.round(s.thisMonth * 100) / 100, byCategory: [...cats].map(([category, total]) => ({ category, total: Math.round(total * 100) / 100 })).sort((a, b) => b.total - a.total) }))
    .sort((a, b) => b.count - a.count);
}
