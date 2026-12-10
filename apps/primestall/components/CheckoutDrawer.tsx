"use client";
// One-tap slide-up checkout: slot picker (coaching), order bump, discount code, M-Pesa STK push or card.

import { CalendarClock, Check, CreditCard, Loader2, Lock, Smartphone, Sparkles, Tag, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Backend } from "@/lib/client/backend";
import { formatMoney, percentOff } from "@/lib/money";
import { formatSlot, formatTz, generateSlots } from "@/lib/slots";
import type { InitResult, Product, PublicStore, Quote } from "@/lib/types";

type Step = { kind: "form" } | { kind: "busy" } | { kind: "stk"; init: Extract<InitResult, { status: "stk" }> } | { kind: "mock"; init: Extract<InitResult, { status: "mock" }> };

const BUYER_KEY = "primestall.buyer";

export function CheckoutDrawer({
  backend,
  store,
  product,
  affiliateRef,
  onClose,
  onDone,
}: {
  backend: Backend;
  store: PublicStore;
  product: Product;
  affiliateRef: string | null;
  onClose: () => void;
  onDone: (orderUrl: string) => void;
}) {
  const cur = store.currency;
  const [step, setStep] = useState<Step>({ kind: "form" });
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState<"mpesa" | "card">(cur === "KES" ? "mpesa" : "card");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [taken, setTaken] = useState<number[]>([]);
  const [slot, setSlot] = useState<number | null>(null);
  const [day, setDay] = useState(0);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const b = JSON.parse(localStorage.getItem(BUYER_KEY) || "{}");
      if (b.name) setName(b.name);
      if (b.email) setEmail(b.email);
      if (b.phone) setPhone(b.phone);
    } catch {
      /* first purchase */
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    sheet.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  useEffect(() => {
    if (product.type !== "coaching") return;
    backend.takenSlots(store.username, product.id).then(setTaken).catch(() => setTaken([]));
  }, [backend, store.username, product]);

  const days = useMemo(() => (product.coaching ? generateSlots(product.coaching, Date.now(), taken) : []), [product, taken]);

  // Live price from the same pricing code the server uses (the server re-prices at initialize anyway).
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      backend
        .quote({ username: store.username, productId: product.id, bump, discountCode: appliedCode || undefined, ref: affiliateRef ?? undefined, email })
        .then((q) => live && setQuote(q))
        .catch(() => live && setQuote(null));
    }, 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [backend, store.username, product.id, bump, appliedCode, affiliateRef, email]);

  // M-Pesa: poll the order until Paystack confirms (the server verifies with Paystack on each poll, throttled).
  useEffect(() => {
    if (step.kind !== "stk") return;
    const key = new URL(step.init.orderUrl, location.href).searchParams.get("k")!;
    const started = Date.now();
    let stop = false;
    const tick = async () => {
      if (stop) return;
      try {
        const o = await backend.order(step.init.reference, key);
        if (o.status === "paid") return onDone(step.init.orderUrl);
        if (o.status === "failed" || o.status === "flagged") {
          setError(o.statusNote || "The payment didn't go through. Try again.");
          return setStep({ kind: "form" });
        }
      } catch {
        /* keep polling */
      }
      if (Date.now() - started > 200_000) {
        setError("We didn't get a confirmation from M-Pesa. If you paid, open your order link from the email; otherwise try again.");
        return setStep({ kind: "form" });
      }
      setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 4000);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [step, backend, onDone]);

  const total = quote?.total ?? product.priceMinor + (bump && product.bump ? product.bump.priceMinor : 0);
  const off = percentOff(product.priceMinor, product.compareAtMinor);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (product.type === "coaching" && slot == null) return setError("Pick a time first.");
    setStep({ kind: "busy" });
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify({ name, email, phone }));
      const init = await backend.initialize({
        username: store.username,
        productId: product.id,
        email,
        name,
        phone: method === "mpesa" ? phone : undefined,
        method,
        discountCode: appliedCode || undefined,
        bump,
        slotStart: slot ?? undefined,
        ref: affiliateRef ?? undefined,
      });
      if (init.status === "redirect") {
        location.href = init.authorizationUrl;
        return;
      }
      if (init.status === "free") return onDone(init.orderUrl);
      setStep(init.status === "stk" ? { kind: "stk", init } : { kind: "mock", init });
    } catch (err) {
      setError((err as Error).message);
      setStep({ kind: "form" });
      if ((err as { code?: string }).code === "slot") backend.takenSlots(store.username, product.id).then(setTaken).catch(() => {});
    }
  }

  async function simulate(init: Extract<InitResult, { status: "mock" }>) {
    setStep({ kind: "busy" });
    try {
      await backend.mockComplete(init.reference, init.accessKey);
      onDone(init.orderUrl);
    } catch (err) {
      setError((err as Error).message);
      setStep({ kind: "form" });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Buy ${product.title}`}>
      <button type="button" aria-label="Close" onClick={onClose} className="animate-fade-in absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        ref={sheet}
        tabIndex={-1}
        className="glass-strong animate-sheet-up relative max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-[32px] px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 outline-none sm:rounded-[32px]"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white/70 hover:text-white">
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3.5 pr-8">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/[0.06] text-3xl ring-1 ring-white/10">{product.emoji}</span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-tight">{product.title}</h2>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-lg font-bold text-gold">{product.priceMinor === 0 ? "Free" : formatMoney(product.priceMinor, cur)}</span>
              {off > 0 && (
                <>
                  <span className="text-sm text-white/35 line-through">{formatMoney(product.compareAtMinor!, cur)}</span>
                  <span className="rounded-full bg-crimson px-1.5 py-0.5 text-[10px] font-bold text-white">-{off}%</span>
                </>
              )}
            </p>
          </div>
        </div>
        {product.description && <p className="mt-3 text-sm leading-relaxed text-white/65">{product.description}</p>}

        {step.kind === "stk" ? (
          <div className="py-10 text-center">
            <div className="animate-pulse-ring mx-auto grid h-20 w-20 place-items-center rounded-full bg-gold/15 text-gold">
              <Smartphone className="h-9 w-9" />
            </div>
            <h3 className="mt-6 text-xl font-bold">Check your phone</h3>
            <p className="mx-auto mt-2 max-w-xs text-sm text-white/65">{step.init.displayText}</p>
            <p className="mt-1 text-sm text-white/40">Total {formatMoney(total, cur)}</p>
            <p className="mt-6 flex items-center justify-center gap-2 text-xs text-white/40">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for M-Pesa confirmation…
            </p>
          </div>
        ) : step.kind === "mock" ? (
          <div className="py-8 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gold/15 px-3 py-1 text-xs font-semibold text-gold ring-1 ring-gold/30">
              <Sparkles className="h-3.5 w-3.5" /> Test mode: no real money moves
            </span>
            <h3 className="mt-5 text-xl font-bold">Simulate the payment</h3>
            <p className="mx-auto mt-2 max-w-xs text-sm text-white/60">
              Paystack keys aren&apos;t set on this store yet, so checkout runs as a demo. The order, split and unlock work exactly like a real sale.
            </p>
            <button type="button" onClick={() => simulate(step.init)} className="btn-gold mt-6 h-13 w-full rounded-2xl py-3.5 text-base">
              Pay {formatMoney(total, cur)} (simulated)
            </button>
            <button type="button" onClick={() => setStep({ kind: "form" })} className="mt-3 text-sm text-white/50 hover:text-white">
              Back
            </button>
          </div>
        ) : (
          <form onSubmit={pay} className="mt-5 space-y-4">
            {product.type === "coaching" && product.coaching && (
              <section aria-label="Pick a time">
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-white/80">
                  <CalendarClock className="h-4 w-4 text-gold" /> Pick a time
                  <span className="font-normal text-white/40">· {product.coaching.durationMin} min · {formatTz(product.coaching.tzOffsetMin)}</span>
                </h3>
                {days.length === 0 ? (
                  <p className="rounded-2xl bg-white/5 p-4 text-sm text-white/50">No open slots right now. Check back soon.</p>
                ) : (
                  <>
                    <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
                      {days.map((d, i) => (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => setDay(i)}
                          className={`shrink-0 rounded-2xl px-3.5 py-2 text-sm font-medium ring-1 transition ${i === day ? "bg-gold text-black ring-gold" : "bg-white/5 text-white/75 ring-white/10"}`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {days[Math.min(day, days.length - 1)].slots.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSlot(s)}
                          aria-pressed={slot === s}
                          className={`rounded-xl py-2 text-sm tabular-nums ring-1 transition ${slot === s ? "bg-gold/20 font-semibold text-gold ring-gold" : "bg-white/5 text-white/75 ring-white/10 hover:bg-white/10"}`}
                        >
                          {formatSlot(s, product.coaching!.tzOffsetMin).split(", ")[1]}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}

            {product.bump && (
              <label className={`flex cursor-pointer gap-3 rounded-2xl border border-dashed p-3.5 transition ${bump ? "border-gold bg-gold/10" : "border-gold/40 bg-gold/[0.04]"}`}>
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md ring-1 ${bump ? "bg-gold ring-gold" : "ring-white/30"}`}>
                  {bump && <Check className="h-3.5 w-3.5 text-black" strokeWidth={3} />}
                </span>
                <input type="checkbox" className="sr-only" checked={bump} onChange={(e) => setBump(e.target.checked)} />
                <span className="text-sm">
                  <span className="font-semibold">
                    Add {product.bump.title} for <span className="text-gold">{formatMoney(product.bump.priceMinor, cur)}</span>
                  </span>
                  {product.bump.description && <span className="mt-0.5 block text-white/55">{product.bump.description}</span>}
                </span>
              </label>
            )}

            <div className="grid gap-2.5">
              <input className="field" placeholder="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              <input className="field" type="email" required placeholder="Email for your receipt" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>

            {total > 0 && (
              <div>
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/5 p-1 ring-1 ring-white/10" role="radiogroup" aria-label="Payment method">
                  {cur === "KES" && (
                    <button type="button" role="radio" aria-checked={method === "mpesa"} onClick={() => setMethod("mpesa")} className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${method === "mpesa" ? "bg-emerald/90 text-white" : "text-white/60"}`}>
                      <Smartphone className="h-4 w-4" /> M-Pesa
                    </button>
                  )}
                  <button type="button" role="radio" aria-checked={method === "card"} onClick={() => setMethod("card")} className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${cur !== "KES" ? "col-span-2" : ""} ${method === "card" ? "bg-white text-black" : "text-white/60"}`}>
                    <CreditCard className="h-4 w-4" /> Card
                  </button>
                </div>
                {method === "mpesa" && (
                  <input className="field mt-2.5" type="tel" inputMode="tel" required placeholder="M-Pesa number, e.g. 0712 345 678" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                )}
              </div>
            )}

            <div>
              {codeOpen ? (
                <div className="flex gap-2">
                  <input className="field flex-1 uppercase" placeholder="Discount code" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" />
                  <button type="button" onClick={() => setAppliedCode(code.trim().toUpperCase())} className="rounded-2xl bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15 hover:bg-white/15">
                    Apply
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setCodeOpen(true)} className="flex items-center gap-1.5 text-sm text-white/55 hover:text-white">
                  <Tag className="h-4 w-4" /> Have a discount code?
                </button>
              )}
              {appliedCode && quote?.discountError && <p className="mt-1.5 text-sm text-red-300">{quote.discountError}</p>}
              {appliedCode && quote?.discountCode && <p className="mt-1.5 text-sm text-emerald">{quote.discountCode} applied</p>}
            </div>

            <dl className="space-y-1.5 rounded-2xl bg-white/[0.03] p-3.5 text-sm ring-1 ring-white/5">
              <Row label={product.title} value={formatMoney(quote?.subtotal ?? product.priceMinor, cur)} />
              {!!quote?.discount && <Row label={`Discount (${quote.discountCode})`} value={"-" + formatMoney(quote.discount, cur)} tone="text-red-300" />}
              {!!quote?.bump && <Row label={product.bump?.title ?? "Add-on"} value={formatMoney(quote.bump, cur)} />}
              <div className="flex justify-between border-t border-white/10 pt-2 text-base font-bold">
                <dt>Total</dt>
                <dd className="text-gold tabular-nums">{formatMoney(total, cur)}</dd>
              </div>
            </dl>

            {error && <p className="rounded-2xl bg-crimson/10 p-3 text-sm text-red-300 ring-1 ring-crimson/30" role="alert">{error}</p>}

            <button type="submit" disabled={step.kind === "busy"} className="btn-gold flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base disabled:opacity-70">
              {step.kind === "busy" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-4 w-4" />}
              {total === 0 ? "Get it free" : method === "mpesa" ? `Pay ${formatMoney(total, cur)} with M-Pesa` : `Pay ${formatMoney(total, cur)}`}
            </button>
            <p className="text-center text-[11px] text-white/35">
              {backend.health.paystack === "mock" ? "Test mode · no real charges" : "Secured by Paystack · M-Pesa · Visa · Mastercard"} · Instant access after payment
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, tone = "text-white/80" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="truncate text-white/55">{label}</dt>
      <dd className={`shrink-0 tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}
