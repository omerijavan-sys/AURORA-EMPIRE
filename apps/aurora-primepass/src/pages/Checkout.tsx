import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, CalendarClock, CheckCircle2, CreditCard, Download, FlaskConical, Loader2, MapPin, PackageCheck, ShieldAlert, ShieldCheck, Smartphone, Store, Lock, Receipt, Milestone as MilestoneIcon, RotateCcw } from 'lucide-react';
import { DELIVERY_LABEL, type Item, type Order, type PayMethod } from '../types';
import { milestoneAmounts, openCode, toKes, type OpenedOffer } from '../lib/payLink';
import { maskPhone, money, orderRef } from '../lib/format';
import { getOrderStore } from '../lib/orders';
import { downloadReceipt, receiptUrl } from '../lib/receipt';
import { ADAPTERS, PaymentError, isLive, savePendingPaystack, takePendingPaystack, verifyPaystack, type PayUpdate, type SimOutcome } from '../services/payments';
import { Badge, Brand, Card, CopyButton, Segmented, Sheet, toast } from '../components/ui';

export function Checkout({ code }: { code: string }) {
  const [state, setState] = useState<{ ok: true; value: OpenedOffer } | { ok: false; message: string; reason: string } | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);

  const reload = useCallback(() => getOrderStore().list().then(setOrders).catch(() => undefined), []);
  useEffect(() => { openCode(code).then(setState); reload(); }, [code, reload]);

  if (!state) return <Shell><div className="glass h-64 animate-pulse rounded-[28px]" aria-busy /></Shell>;
  if (!state.ok) {
    return (
      <Shell>
        <Card className="text-center">
          <ShieldAlert className="mx-auto size-10 text-rose-300" />
          <h1 className="mt-3 text-lg font-semibold">{state.reason === 'tampered' ? 'Do not pay: this link was changed' : 'This link cannot be opened'}</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm text-zinc-400">{state.message}</p>
        </Card>
      </Shell>
    );
  }

  const { offer, sellerId } = state.value;
  const single = offer.items.length === 1;
  // Match on seller + product, so buying via a storefront link is remembered on that product's own link too.
  const mine = (it: Item) => orders.filter((o) => o.sellerId === sellerId && o.itemId === it.id);

  return (
    <Shell>
      <SellerHeader opened={state.value} />
      {single ? (
        <ItemPanel opened={state.value} item={offer.items[0]} orders={mine(offer.items[0])} onPaid={reload} inline />
      ) : (
        <>
          <div className="flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500"><Store className="size-3.5" /> Storefront · {offer.items.length} items</div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {offer.items.map((it) => {
              const bought = mine(it).length > 0;
              return (
                <li key={it.id} className="glass animate-rise flex flex-col rounded-[26px] p-5">
                  <div className="flex-1">
                    <Badge tone="zinc">{DELIVERY_LABEL[it.delivery]}</Badge>
                    <h2 className="mt-3 text-base font-semibold leading-snug">{it.title}</h2>
                    {it.description && <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-zinc-400">{it.description}</p>}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="tabular text-xl font-bold text-amber-200">{money(it.price, it.currency)}</p>
                    <button className="btn-primary" onClick={() => setOpen(it)}>{bought ? 'View' : 'Buy'}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Sheet open={!!open} onClose={() => { setOpen(null); reload(); }} title={open?.title ?? ''}>
            {open && <ItemPanel opened={state.value} item={open} orders={mine(open)} onPaid={reload} />}
          </Sheet>
        </>
      )}
      <p className="px-2 pb-2 text-center text-[11px] leading-relaxed text-zinc-600">
        Seller ID {sellerId}. PrimePass checks that this link is unchanged; it does not vouch for the seller. Only pay people you trust.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <div className="aurora-bg" aria-hidden />
      <header className="mx-auto flex max-w-xl items-center justify-between px-4 py-4"><Brand />
        <Badge icon={Lock} tone="zinc">Secure checkout</Badge></header>
      <main className="mx-auto max-w-xl space-y-4 px-4 pb-16">{children}</main>
    </div>
  );
}

function SellerHeader({ opened }: { opened: OpenedOffer }) {
  const { offer, sellerId } = opened;
  return (
    <Card>
      <div className="flex items-center gap-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-400/40 to-amber-300/30 text-xl font-extrabold text-white ring-1 ring-white/15">{offer.seller.name.slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{offer.seller.name}</h1>
          {offer.seller.handle && <p className="truncate text-sm text-zinc-400">{offer.seller.handle}</p>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge icon={ShieldCheck} tone="violet" title="The link's signature matches its contents, so price and payout details are as the seller set them.">Link unchanged</Badge>
        <Badge icon={BadgeCheck} tone="gold" title="Compare this ID with the one on the seller's Primegram profile. A match means the link came from the same key.">Seller ID {sellerId}</Badge>
        {!isLive && <Badge icon={FlaskConical} tone="amber" title="Payments are simulated. No money moves.">Test mode</Badge>}
      </div>
    </Card>
  );
}

/* --------------------------------- item panel --------------------------------- */
function ItemPanel({ opened, item, orders, onPaid, inline }: { opened: OpenedOffer; item: Item; orders: Order[]; onPaid: () => void; inline?: boolean }) {
  const [paid, setPaid] = useState<Order | null>(null);
  const prior = item.delivery !== 'service' ? orders[0] ?? null : null; // one-off items: remember a past purchase
  const done = paid ?? prior;

  const body = (
    <>
      <div className="mb-4">
        <Badge tone="zinc">{DELIVERY_LABEL[item.delivery]}</Badge>
        <h2 className="mt-3 text-xl font-bold leading-snug">{item.title}</h2>
        {item.description && <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{item.description}</p>}
      </div>
      {done ? (
        <Delivered opened={opened} item={item} order={done} returning={!paid} orders={orders} onAnother={item.delivery === 'service' ? () => setPaid(null) : undefined} />
      ) : (
        <PayForm opened={opened} item={item} orders={orders} onSuccess={(o) => { setPaid(o); onPaid(); }} />
      )}
    </>
  );
  return inline ? <Card>{body}</Card> : <div>{body}</div>;
}

/* -------------------------------- payment form -------------------------------- */
function PayForm({ opened, item, orders, onSuccess }: { opened: OpenedOffer; item: Item; orders: Order[]; onSuccess: (o: Order) => void }) {
  const { offer, sellerId, offerId } = opened;
  const seller = offer.seller;
  const amounts = useMemo(() => (item.delivery === 'service' ? milestoneAmounts(item) : [item.price]), [item]);
  const paidIdx = new Set(orders.filter((o) => o.milestone).map((o) => o.milestone!.index));
  const nextIdx = Math.max(0, amounts.findIndex((_, i) => !paidIdx.has(i)));
  const [mIdx, setMIdx] = useState(nextIdx);
  const available = (['mpesa', 'paystack'] as PayMethod[]).filter((m) => ADAPTERS[m].available(seller, item.currency).ok);
  const [method, setMethod] = useState<PayMethod>(available[0] ?? 'mpesa');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [outcome, setOutcome] = useState<SimOutcome>('success');
  const [status, setStatus] = useState<PayUpdate | null>(null);
  const [busy, setBusy] = useState(false);

  const amount = amounts[mIdx];
  const kes = toKes(amount, item.currency, offer.kesPerUsd);
  const fx = item.currency === 'USD' && method === 'mpesa';
  const label = item.delivery === 'service' ? `Milestone ${mIdx + 1} of ${amounts.length}: ${item.milestones![mIdx].title}` : item.title;

  const complete = useCallback(async (u: PayUpdate) => {
    const order: Order = {
      ref: orderRef(), offerId, sellerId, sellerName: seller.name, itemId: item.id, title: item.title, amount, currency: item.currency,
      chargedKes: fx ? kes : undefined, method, providerRef: u.providerRef, buyerPhone: method === 'mpesa' && phone ? maskPhone(phone) : undefined,
      delivery: item.delivery, mode: isLive ? 'live' : 'test', createdAt: new Date().toISOString(),
      milestone: item.delivery === 'service' ? { index: mIdx, of: amounts.length, title: item.milestones![mIdx].title } : undefined,
    };
    try { await getOrderStore().add(order); } catch { toast('Paid, but this device could not save the order. Download your receipt now.', 'error'); }
    onSuccess(order);
  }, [offerId, sellerId, seller.name, item, amount, fx, kes, method, phone, mIdx, amounts.length, onSuccess]);

  // Returning from Paystack's hosted page.
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get('reference');
    if (!isLive || !ref) return;
    const pending = takePendingPaystack(ref);
    const p = pending?.payload as { itemId: string; mIdx: number } | undefined;
    if (!pending || !p || p.itemId !== item.id) return;
    setBusy(true); setMIdx(p.mIdx); setMethod('paystack'); setStatus({ state: 'pending', message: 'Confirming your card payment…' });
    verifyPaystack(ref).then((u) => (u.state === 'success' ? complete(u) : setStatus(u))).catch((e) => setStatus({ state: 'failed', message: (e as Error).message })).finally(() => setBusy(false));
    history.replaceState(null, '', location.pathname + location.search.replace(/[?&](reference|trxref)=[^&]*/g, '').replace(/^&/, '?'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pay = async () => {
    setBusy(true); setStatus({ state: 'pending', message: 'Starting…' });
    try {
      const reference = orderRef();
      if (isLive && method === 'paystack') savePendingPaystack({ reference, returnUrl: location.href, payload: { itemId: item.id, mIdx } });
      const u = await ADAPTERS[method].start({ reference, title: label, amount, currency: item.currency, amountKes: kes, seller, phone, email, outcome }, setStatus);
      if (u.state === 'success') await complete(u); else setStatus(u);
    } catch (e) {
      setStatus({ state: 'failed', message: e instanceof PaymentError ? e.message : 'Something went wrong. You were not charged. Try again.' });
    } finally { setBusy(false); }
  };

  if (!available.length) return <p className="rounded-2xl bg-rose-400/10 p-4 text-sm text-rose-200">This seller cannot take payments for this item right now.</p>;

  return (
    <div className="space-y-4">
      {item.delivery === 'service' && (
        <div>
          <span className="label">Pay a milestone</span>
          <ul className="space-y-2">
            {amounts.map((a, i) => {
              const isPaid = paidIdx.has(i);
              return (
                <li key={i}>
                  <button disabled={isPaid || busy} onClick={() => setMIdx(i)} aria-pressed={mIdx === i}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm transition ${isPaid ? 'bg-emerald-400/10 text-emerald-300' : mIdx === i ? 'bg-white/12 ring-1 ring-violet-300/50' : 'glass-inset hover:bg-white/10'}`}>
                    <span className="flex min-w-0 items-center gap-2.5"><MilestoneIcon className="size-4 shrink-0" /><span className="truncate font-medium">{i + 1}. {item.milestones![i].title}</span><span className="text-xs text-zinc-500">{item.milestones![i].percent}%</span></span>
                    <span className="tabular shrink-0 font-semibold">{isPaid ? 'Paid' : money(a, item.currency)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="glass-inset flex items-end justify-between rounded-2xl px-4 py-3.5">
        <div><p className="label !mb-0.5">You pay</p><p className="tabular text-3xl font-extrabold text-amber-200">{money(amount, item.currency)}</p></div>
        {fx && <p className="tabular text-right text-[11px] text-zinc-500">charged as {money(kes, 'KES')}<br />at 1 USD = KSh {offer.kesPerUsd}</p>}
      </div>

      {available.length > 1 && (
        <Segmented<PayMethod> label="Payment method" className="w-full [&>button]:flex-1" value={method} onChange={(m) => { setMethod(m); setStatus(null); }}
          options={[{ value: 'mpesa', label: <span className="inline-flex items-center gap-1.5"><Smartphone className="size-3.5" />M-Pesa</span> }, { value: 'paystack', label: <span className="inline-flex items-center gap-1.5"><CreditCard className="size-3.5" />Card</span> }]} />
      )}

      {method === 'mpesa' ? (
        <label className="block"><span className="label">M-Pesa phone number</span>
          <input className="field tabular text-base" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy} />
          <span className="mt-1.5 block text-[11px] text-zinc-500">You will get a prompt on this phone. Nothing is charged until you enter your PIN.</span></label>
      ) : isLive ? (
        <label className="block"><span className="label">Email for your receipt</span>
          <input className="field text-base" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
          <span className="mt-1.5 block text-[11px] text-zinc-500">You will enter your card on Paystack's own secure page. PrimePass never sees card details.</span></label>
      ) : (
        <p className="glass-inset rounded-2xl p-3.5 text-xs leading-relaxed text-zinc-400">Test checkout: no card details are asked for or stored. Live card payments open Paystack's own secure page.</p>
      )}

      {!isLive && (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] p-3.5">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300"><FlaskConical className="size-3.5" /> Test mode: pick the result</p>
          <Segmented<SimOutcome> label="Simulated outcome" value={outcome} onChange={setOutcome} options={[{ value: 'success', label: 'Approve' }, { value: 'cancelled', label: 'Cancel' }, { value: 'failed', label: 'Decline' }]} />
        </div>
      )}

      <button className={method === 'mpesa' ? 'btn-mpesa w-full !py-3.5 text-base' : 'btn-primary w-full !py-3.5 text-base'} disabled={busy || (method === 'mpesa' && !phone.trim())} onClick={pay}>
        {busy ? <Loader2 className="size-5 animate-spin" /> : method === 'mpesa' ? <Smartphone className="size-5" /> : <CreditCard className="size-5" />}
        {busy ? 'Waiting…' : method === 'mpesa' ? `Pay ${money(kes, 'KES')} with M-Pesa` : `Pay ${money(amount, item.currency)} by card`}
      </button>

      <div aria-live="polite" className="min-h-[1.25rem]">
        {status && (
          <p className={`flex items-start gap-2 rounded-2xl px-3.5 py-3 text-sm ${status.state === 'pending' ? 'bg-violet-400/10 text-violet-200' : 'bg-rose-400/10 text-rose-200'}`}>
            {status.state === 'pending' ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" /> : <ShieldAlert className="mt-0.5 size-4 shrink-0" />}
            <span>{status.message}{status.state !== 'pending' && ' You were not charged.'}</span>
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ after payment ------------------------------ */
function Delivered({ opened, item, order, returning, orders, onAnother }: { opened: OpenedOffer; item: Item; order: Order; returning: boolean; orders: Order[]; onAnother?: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => { receiptUrl(order).then(setUrl); }, [order]);
  const test = order.mode === 'test';
  const remaining = item.milestones ? item.milestones.length - new Set([...orders.filter((o) => o.milestone).map((o) => o.milestone!.index), order.milestone?.index ?? -1]).size : 0;

  return (
    <div className="space-y-4">
      <div className="text-center">
        <div className="animate-pop mx-auto grid size-16 place-items-center rounded-full bg-emerald-400/15 ring-1 ring-emerald-300/40"><CheckCircle2 className="size-9 text-emerald-300" /></div>
        <h3 className="mt-3 text-xl font-bold">{returning ? 'You already bought this' : test ? 'Test payment approved' : 'Payment received'}</h3>
        <p className="mt-1 text-xs text-zinc-500">Order <span className="font-mono text-amber-200">{order.ref}</span>{order.providerRef && <> · {order.method === 'mpesa' ? 'M-Pesa' : 'Paystack'} <span className="font-mono">{order.providerRef}</span></>}</p>
        {test && <p className="mx-auto mt-2 max-w-xs rounded-xl bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">TEST MODE: no money moved, and this receipt is not proof of payment.</p>}
      </div>

      {item.delivery === 'digital' && (
        <div className="rounded-3xl border border-violet-300/25 bg-violet-400/[0.06] p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><PackageCheck className="size-4 text-violet-300" /> Your download is unlocked</p>
          {item.digital?.url && <a className="btn-primary w-full" href={item.digital.url} target="_blank" rel="noopener noreferrer"><Download className="size-4" /> Download now</a>}
          {item.digital?.note && <p className="mt-3 rounded-2xl bg-black/30 p-3 text-sm text-zinc-200">{item.digital.note}</p>}
        </div>
      )}
      {item.delivery === 'service' && (
        <div className="rounded-3xl border border-violet-300/25 bg-violet-400/[0.06] p-4 text-sm">
          <p className="mb-1 flex items-center gap-2 font-semibold"><CalendarClock className="size-4 text-violet-300" /> {order.milestone ? `Milestone ${order.milestone.index + 1} of ${order.milestone.of} paid` : 'Paid'}</p>
          <p className="text-zinc-400">{remaining > 0 ? `${remaining} milestone${remaining === 1 ? '' : 's'} left. ` : 'All milestones paid. '}Message {opened.offer.seller.handle || opened.offer.seller.name} to agree the next steps, and quote your order reference.</p>
          {remaining > 0 && onAnother && <button className="btn-ghost mt-3" onClick={onAnother}>Pay the next milestone</button>}
        </div>
      )}
      {item.delivery === 'pickup' && item.pickup && (
        <div className="rounded-3xl border border-violet-300/25 bg-violet-400/[0.06] p-4 text-sm">
          <p className="mb-2 flex items-center gap-2 font-semibold"><MapPin className="size-4 text-violet-300" /> Pickup details</p>
          <p className="text-zinc-200">{item.pickup.location}</p>
          {item.pickup.window && <p className="text-zinc-400">{item.pickup.window}</p>}
          <p className="mt-2 text-xs text-zinc-500">Show order reference <b className="font-mono text-amber-200">{order.ref}</b> when you collect.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <button className="btn-ghost" onClick={() => downloadReceipt(order).catch(() => toast('Could not create the receipt image', 'error'))}><Receipt className="size-4" /> Receipt</button>
        <CopyButton text={url} label="Receipt link" />
      </div>
      <p className="text-center text-[11px] text-zinc-600"><RotateCcw className="mr-1 inline size-3" />Reopen this link on this device to see this again. Clearing browser data removes it, so save your receipt.</p>
    </div>
  );
}
