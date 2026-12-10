"use client";
// After checkout: waits for the confirmed payment, then unlocks downloads (signed, expiring), bookings and invites.

import { CalendarPlus, CheckCircle2, Clock, Download, ExternalLink, Loader2, ShieldAlert, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { getBackend, getDemoBackend } from "@/lib/client/backend";
import { formatMoney } from "@/lib/money";
import type { Deliverable, OrderView } from "@/lib/types";

function calendarUrl(title: string, start: number, minutes: number, details?: string) {
  const f = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${f(start)}/${f(start + minutes * 60_000)}`, details: details ?? "" });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function OrderPage({ reference }: { reference: string }) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const key = params.get("k") ?? "";
    let stop = false;
    const started = Date.now();
    (async () => {
      const backend = params.get("local") ? getDemoBackend() : await getBackend();
      const tick = async () => {
        if (stop) return;
        try {
          const o = await backend.order(reference, key);
          setOrder(o);
          if (o.status !== "pending") return;
        } catch (e) {
          return setError((e as Error).message);
        }
        if (Date.now() - started > 25_000) setSlow(true);
        if (Date.now() - started < 10 * 60_000) setTimeout(tick, Date.now() - started < 60_000 ? 2500 : 8000);
      };
      tick();
    })();
    return () => {
      stop = true;
    };
  }, [reference]);

  if (error)
    return (
      <Shell>
        <ShieldAlert className="mx-auto h-12 w-12 text-crimson" />
        <h1 className="mt-4 text-xl font-bold">{error}</h1>
      </Shell>
    );
  if (!order)
    return (
      <Shell>
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-white/40" />
      </Shell>
    );

  const storeUrl = `/@${order.store.username}`;
  return (
    <Shell>
      {order.status === "paid" ? (
        <>
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald/15 ring-1 ring-emerald/40">
            <CheckCircle2 className="h-11 w-11 text-emerald" />
          </div>
          <h1 className="mt-5 text-2xl font-bold">You&apos;re in!</h1>
          <p className="mt-1 text-white/60">
            {order.totalMinor === 0 ? "Free order" : `Paid ${formatMoney(order.totalMinor, order.currency)}`} · receipt to {order.buyerEmail}
          </p>
          <ul className="mt-7 space-y-3 text-left">
            {order.deliverables.map((d, i) => (
              <li key={i}>
                <DeliverableCard d={d} />
              </li>
            ))}
          </ul>
          <p className="mt-6 text-xs text-white/35">Bookmark this page: it&apos;s your access link. Download links refresh each time you open it.</p>
        </>
      ) : order.status === "pending" ? (
        <>
          <div className="animate-pulse-ring mx-auto grid h-20 w-20 place-items-center rounded-full bg-gold/15">
            <Clock className="h-10 w-10 text-gold" />
          </div>
          <h1 className="mt-5 text-2xl font-bold">Confirming your payment…</h1>
          <p className="mt-2 text-white/60">This usually takes a few seconds. Keep this page open.</p>
          {slow && <p className="mt-3 text-sm text-white/45">Still waiting on Paystack. If you completed the payment, this page will unlock as soon as it&apos;s confirmed.</p>}
        </>
      ) : (
        <>
          <ShieldAlert className="mx-auto h-14 w-14 text-crimson" />
          <h1 className="mt-4 text-2xl font-bold">{order.status === "flagged" ? "We're checking this payment" : "Payment didn't go through"}</h1>
          <p className="mt-2 text-white/60">
            {order.status === "flagged" ? "The payment needs a manual check by the creator. You won't be charged twice." : order.statusNote || "No money was taken. You can try again."}
          </p>
        </>
      )}
      <div className="glass mt-8 flex items-center gap-3 rounded-2xl p-3 text-left">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/5 text-2xl">{order.product.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{order.product.title}</p>
          <p className="text-xs text-white/45">
            from {order.store.displayName} · {order.reference}
          </p>
        </div>
      </div>
      <a href={storeUrl} className="mt-6 inline-block text-sm text-gold">
        ← Back to {order.store.displayName}&apos;s store
      </a>
    </Shell>
  );
}

function DeliverableCard({ d }: { d: Deliverable }) {
  if (d.kind === "booking") {
    return (
      <div className="glass rounded-2xl p-4">
        <p className="flex items-center gap-2 font-semibold">
          <CalendarPlus className="h-5 w-5 text-gold" /> {d.title}
        </p>
        {d.slotStart && (
          <p className="mt-1 text-sm text-white/70">
            {new Date(d.slotStart).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · {d.durationMin} min
          </p>
        )}
        {d.note && <p className="mt-2 text-sm text-white/55">{d.note}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {d.url && (
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm">
              <ExternalLink className="h-4 w-4" /> Call link
            </a>
          )}
          {d.slotStart && (
            <a href={calendarUrl(d.title, d.slotStart, d.durationMin ?? 30, d.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-sm ring-1 ring-white/15">
              Add to calendar
            </a>
          )}
        </div>
      </div>
    );
  }
  const Icon = d.kind === "community" ? Users : Download;
  return (
    <div className="glass flex items-center gap-3 rounded-2xl p-4">
      <Icon className="h-5 w-5 shrink-0 text-gold" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{d.title}</p>
        {d.note && <p className="text-sm text-white/55">{d.note}</p>}
        {d.expiresAt && <p className="text-xs text-white/40">Link expires {new Date(d.expiresAt).toLocaleString()}</p>}
      </div>
      {d.url && (
        <a href={d.url} target="_blank" rel="noopener noreferrer" download={d.kind !== "community" ? "" : undefined} className="btn-gold shrink-0 rounded-xl px-4 py-2 text-sm">
          {d.kind === "community" ? "Join" : "Download"}
        </a>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-md text-center">{children}</div>
    </main>
  );
}
