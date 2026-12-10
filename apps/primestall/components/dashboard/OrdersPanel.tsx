"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { Backend } from "@/lib/client/backend";
import { formatMoney } from "@/lib/money";
import type { OrderSummary } from "@/lib/types";
import { Section } from "./ui";

const BADGE: Record<OrderSummary["status"], string> = {
  paid: "bg-emerald/15 text-emerald ring-emerald/30",
  pending: "bg-white/10 text-white/60 ring-white/15",
  failed: "bg-white/5 text-white/40 ring-white/10",
  flagged: "bg-crimson/15 text-red-300 ring-crimson/30",
};

function csv(rows: OrderSummary[]): string {
  const head = ["reference", "created", "status", "product", "buyer_email", "buyer_name", "method", "currency", "total", "platform_fee", "affiliate", "net", "discount_code", "affiliate_code", "slot"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const m = (n: number) => (n / 100).toFixed(2);
  return [head.join(","), ...rows.map((o) => [o.reference, new Date(o.createdAt).toISOString(), o.status, o.productTitle, o.buyerEmail, o.buyerName, o.method, o.currency, m(o.totalMinor), m(o.platformFeeMinor), m(o.affiliateMinor), m(o.creatorNetMinor), o.discountCode, o.affiliateCode, o.slotStart ? new Date(o.slotStart).toISOString() : ""].map(esc).join(","))].join("\n");
}

export function OrdersPanel({ backend, token }: { backend: Backend; token: string }) {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    backend.orders(token).then(setOrders, (e) => setError((e as Error).message));
  }, [backend, token]);
  if (error) return <p className="text-red-300">{error}</p>;
  if (!orders) return <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-white/40" />;
  return (
    <Section
      title="Orders"
      hint="Fulfilment is automatic: buyers get their download, booking or invite the moment Paystack confirms."
      action={
        orders.length > 0 && (
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv(orders))}`} download="primestall-orders.csv" className="rounded-full bg-white/10 px-3.5 py-1.5 text-sm ring-1 ring-white/15">
            Export CSV
          </a>
        )
      }
    >
      {orders.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/40">No orders yet. Share your store link to get your first sale.</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {orders.map((o) => (
            <li key={o.reference} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{o.productTitle}</p>
                <p className="truncate text-xs text-white/45">
                  {o.buyerName ? `${o.buyerName} · ` : ""}
                  {o.buyerEmail} · {new Date(o.createdAt).toLocaleString()}
                  {o.slotStart ? ` · call ${new Date(o.slotStart).toLocaleString()}` : ""}
                </p>
                {o.statusNote && <p className="text-xs text-red-300">{o.statusNote}</p>}
              </div>
              <div className="text-right text-xs text-white/45">
                {o.discountCode && <span className="mr-2 rounded bg-white/5 px-1.5 py-0.5 font-mono">{o.discountCode}</span>}
                {o.affiliateCode && <span className="mr-2 rounded bg-white/5 px-1.5 py-0.5">via {o.affiliateCode}</span>}
                {o.mode !== "live" && <span className="mr-2 uppercase">{o.mode}</span>}
                {o.method}
              </div>
              <div className="w-28 text-right">
                <p className="text-sm font-semibold tabular-nums">{formatMoney(o.totalMinor, o.currency)}</p>
                <p className="text-xs tabular-nums text-emerald">net {formatMoney(o.creatorNetMinor, o.currency)}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${BADGE[o.status]}`}>{o.status}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
