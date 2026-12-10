"use client";

import { AlertTriangle, CalendarDays, CreditCard, Hash, Pencil, Receipt, Store, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { ExpenseCategory, ReceiptData } from "@/lib/intel/receipt";
import { formatMoney } from "@/lib/intel/text";
import { editReceipt } from "@/lib/scan/actions";

const CATEGORIES: ExpenseCategory[] = ["Groceries", "Dining", "Fuel & Transport", "Utilities & Bills", "Health", "Shopping", "Office & Business", "Travel & Lodging", "Other"];

export function ReceiptCard({ docId, r }: { docId: string; r: ReceiptData }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ merchant: r.merchant ?? "", date: r.date ?? "", total: r.total?.toString() ?? "", currency: r.currency ?? "", category: r.category });
  const money = (v: number | null) => (v === null ? "—" : formatMoney(v, r.currency));
  const risks = r.alerts.filter((a) => a.level === "risk");
  const warns = r.alerts.filter((a) => a.level === "warn");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Badge tone="gold" icon={Receipt}>
            {r.docType === "invoice" ? "Invoice" : "Receipt"}
          </Badge>
          <p className="mt-2 flex items-center gap-2 truncate text-lg font-semibold">
            <Store className="size-4 shrink-0 text-white/40" />
            {r.merchant ?? "Unknown merchant"}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/50">
            <span className="flex items-center gap-1">
              <CalendarDays className="size-3.5" />
              {r.date ?? "No date found"}
            </span>
            {r.paymentMethod && (
              <span className="flex items-center gap-1">
                <CreditCard className="size-3.5" />
                {r.paymentMethod}
              </span>
            )}
            {r.invoiceNumber && (
              <span className="flex items-center gap-1">
                <Hash className="size-3.5" />
                {r.invoiceNumber}
              </span>
            )}
            <span>{r.category}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Total</p>
          <p className="text-gold-glow text-3xl font-semibold tabular-nums">{money(r.total)}</p>
          {r.dueDate && <p className="text-xs text-white/50">Due {r.dueDate}</p>}
        </div>
      </div>

      {(risks.length > 0 || warns.length > 0) && (
        <ul className="space-y-2">
          {[...risks, ...warns].map((a, i) => (
            <li key={i} className={`flex gap-3 rounded-2xl border p-3 text-sm ${a.level === "risk" ? "glow-crimson border-crimson/50 bg-crimson/10" : "border-gold/40 bg-gold/10"}`}>
              {a.level === "risk" ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-crimson" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-gold" />}
              <span>
                <span className={`font-semibold ${a.level === "risk" ? "text-crimson" : "text-gold"}`}>{a.title}</span>
                <span className="block text-white/70">{a.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {r.items.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-[11px] uppercase tracking-wider text-white/45">
              <tr>
                <th className="px-3 py-2 font-semibold">Item</th>
                <th className="px-3 py-2 text-right font-semibold">Qty</th>
                <th className="px-3 py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {r.items.map((it, i) => (
                <tr key={i} className="border-t border-white/5">
                  <td className="px-3 py-2">{it.description}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-white/60">{it.qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{money(it.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="text-white/70">
              {r.subtotal !== null && <Row label="Subtotal" value={money(r.subtotal)} />}
              {r.discount !== null && <Row label="Discount" value={`−${money(r.discount)}`} />}
              {r.tax !== null && <Row label="Tax / VAT" value={money(r.tax)} />}
              {r.tip !== null && <Row label="Tip / service" value={money(r.tip)} />}
              <Row label="Total" value={money(r.total)} strong />
            </tfoot>
          </table>
        </div>
      )}

      {editing ? (
        <form
          className="grid gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const total = form.total.trim() ? Number(form.total.replace(/,/g, "")) : null;
            void editReceipt(docId, {
              merchant: form.merchant.trim() || null,
              date: /^\d{4}-\d{2}-\d{2}$/.test(form.date) ? form.date : null,
              total: total !== null && Number.isFinite(total) ? total : null,
              currency: form.currency.trim().toUpperCase() || null,
              category: form.category,
            });
            setEditing(false);
          }}
        >
          <Field label="Merchant" value={form.merchant} onChange={(v) => setForm({ ...form, merchant: v })} />
          <Field label="Date" type="date" value={form.date} onChange={(v) => setForm({ ...form, date: v })} />
          <Field label="Total" inputMode="decimal" value={form.total} onChange={(v) => setForm({ ...form, total: v })} />
          <Field label="Currency (e.g. KES)" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} />
          <label className="text-xs text-white/50 sm:col-span-2">
            Category
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })} className="mt-1 w-full rounded-xl border border-white/10 bg-charcoal px-3 py-2 text-sm text-white">
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="primary" type="submit">
              Save
            </Button>
          </div>
        </form>
      ) : (
        <Button onClick={() => setEditing(true)} className="!py-2 text-xs">
          <Pencil className="size-3.5" />
          Correct details
        </Button>
      )}
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr className="border-t border-white/10">
      <td className={`px-3 py-2 ${strong ? "font-semibold text-white" : ""}`} colSpan={2}>
        {label}
      </td>
      <td className={`px-3 py-2 text-right tabular-nums ${strong ? "font-semibold text-gold" : ""}`}>{value}</td>
    </tr>
  );
}

function Field({ label, value, onChange, type = "text", inputMode }: { label: string; value: string; onChange: (v: string) => void; type?: string; inputMode?: "decimal" }) {
  return (
    <label className="text-xs text-white/50">
      {label}
      <input type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-charcoal px-3 py-2 text-sm text-white outline-none focus:border-gold/50" />
    </label>
  );
}
