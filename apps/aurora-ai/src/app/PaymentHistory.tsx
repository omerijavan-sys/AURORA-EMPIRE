import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { History, Loader2, X } from "lucide-react";
import { modelInfo } from "./models";
import { ksh, myCreditHistory, myPayments, planName, whenText, type CreditUse, type MyPayment } from "./plans";

const STATUS: Record<string, string> = { paid: "Paid", pending: "Waiting", failed: "Didn't go through", abandoned: "Not finished" };
const USE: Record<string, string> = { charge: "Used", refund: "Given back", plan: "Plan", reset: "Monthly refill", expire: "Plan ended", topup: "Top-up", admin: "From an admin" };

/** Your Aurora AI payments (plans and top-ups) and where your credits went. */
export default function PaymentHistory({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<"payments" | "credits">("payments");
  const [pays, setPays] = useState<MyPayment[] | null>(null), [uses, setUses] = useState<CreditUse[] | null>(null);
  useEffect(() => { void myPayments().then(setPays).catch(() => setPays([])); void myCreditHistory().then(setUses).catch(() => setUses([])); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const list = tab === "payments" ? pays : uses;
  return createPortal(
    <div className="fixed inset-0 z-[115] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Payment history" onClick={(e) => e.stopPropagation()}
        className="safe-area-bottom max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold"><History className="h-4 w-4 text-cyan-300" />Payment history</h2>
          <button onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <div className="mb-3 flex gap-2" role="tablist">
          {(["payments", "credits"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tab === t ? "bg-white text-black" : "bg-white/10"}`}>{t === "payments" ? "Payments" : "Credit use"}</button>
          ))}
        </div>
        {list === null ? <p className="flex items-center gap-2 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
          : list.length === 0 ? <p className="text-sm text-white/60">{tab === "payments" ? "No payments yet." : "No credits used yet."}</p>
          : tab === "payments" ? (
            <ul className="divide-y divide-white/10">
              {(pays ?? []).map((p) => (
                <li key={p.reference} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{p.kind === "plan" ? `${planName(p.plan ?? "")} plan, 30 days` : `${p.credits.toLocaleString("en-KE")} credits`}</span>
                    <span className="block truncate text-[11px] text-white/50">{whenText(p.paid_at ?? p.created_at)}{p.channel ? ` · ${p.channel === "mobile_money" ? "M-Pesa" : p.channel}` : ""} · {p.reference}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-bold">{ksh(p.amount_kes)}</span>
                    <span className={`block text-[11px] ${p.status === "paid" ? "text-emerald-300" : p.status === "pending" ? "text-amber-200" : "text-white/45"}`}>{STATUS[p.status] ?? p.status}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-white/10">
              {(uses ?? []).map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm">{USE[u.kind] ?? u.kind}{u.model ? ` · ${modelInfo(u.model).id === u.model ? modelInfo(u.model).name : u.model}` : ""}{u.long ? " · long chat" : ""}{u.refunded ? " · given back" : ""}</span>
                    <span className="block text-[11px] text-white/50">{whenText(u.at)}{u.note ? ` · ${u.note}` : ""}</span>
                  </span>
                  <span className={`shrink-0 text-sm font-bold ${u.amount < 0 ? "text-white/80" : "text-emerald-300"}`}>{u.amount > 0 ? "+" : ""}{u.amount.toLocaleString("en-KE")}</span>
                </li>
              ))}
            </ul>
          )}
        <p className="mt-3 text-[10px] text-white/40">Receipts come from Paystack by email. Questions about a payment: support@primegramx.co.ke.</p>
      </div>
    </div>, document.body);
}
