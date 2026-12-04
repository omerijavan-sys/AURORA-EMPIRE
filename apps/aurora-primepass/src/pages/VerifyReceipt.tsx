import { useEffect, useState } from 'react';
import { CheckCircle2, FlaskConical, ShieldAlert, Receipt, FilePlus2, Info } from 'lucide-react';
import { fmtDate, money } from '../lib/format';
import { downloadReceipt, readReceipt, receiptToOrder, type ReceiptCheck } from '../lib/receipt';
import { STORAGE, getOrderStore, load } from '../lib/orders';
import { sellerIdOf, type StoredKey } from '../lib/crypto';
import { Badge, Brand, Card, toast } from '../components/ui';

export function VerifyReceipt({ code }: { code: string }) {
  const [r, setR] = useState<ReceiptCheck | null>(null);
  const [mine, setMine] = useState(false);
  useEffect(() => {
    readReceipt(code).then(async (x) => {
      setR(x);
      const key = load<StoredKey | null>(STORAGE.key, null);
      if (x.ok && key) setMine((await sellerIdOf(key.pub)) === x.data.sid);
    });
  }, [code]);

  const rows = r?.ok ? ([
    ['Order reference', r.data.r], ['Item', r.data.t], ...(r.data.ms ? [['Milestone', r.data.ms]] : []),
    ['Amount', money(r.data.a, r.data.c) + (r.data.ka ? ` (charged ${money(r.data.ka, 'KES')})` : '')],
    ['Paid with', r.data.m === 'mpesa' ? 'M-Pesa' : 'Card (Paystack)'], [r.data.m === 'mpesa' ? 'M-Pesa receipt' : 'Paystack reference', r.data.mr ?? 'none'],
    ['Seller', `${r.data.sn} · ${r.data.sid}`], ['Date', fmtDate(r.data.d)],
  ] as [string, string][]) : [];

  return (
    <div className="min-h-dvh">
      <div className="aurora-bg" aria-hidden />
      <header className="mx-auto flex max-w-xl items-center px-4 py-4"><Brand /></header>
      <main className="mx-auto max-w-xl space-y-4 px-4 pb-16">
        {!r ? <div className="glass h-64 animate-pulse rounded-[28px]" aria-busy /> : !r.ok ? (
          <Card className="text-center"><ShieldAlert className="mx-auto size-10 text-rose-300" /><h1 className="mt-3 text-lg font-semibold">This receipt cannot be read</h1><p className="mt-2 text-sm text-zinc-400">The link is damaged or was not made by PrimePass.</p></Card>
        ) : (
          <Card>
            <div className="text-center">
              <Receipt className="mx-auto size-9 text-violet-300" />
              <h1 className="mt-2 text-xl font-bold">Receipt {r.data.r}</h1>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {r.data.mode === 'test' ? <Badge icon={FlaskConical} tone="amber">TEST MODE · no money moved</Badge> : <Badge icon={CheckCircle2} tone="green">Live payment record</Badge>}
                {r.intact ? <Badge tone="violet">Record intact</Badge> : <Badge icon={ShieldAlert} tone="rose">Record does not match its checksum</Badge>}
              </div>
            </div>
            <dl className="mt-5 divide-y divide-white/5">
              {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5 text-sm"><dt className="text-zinc-500">{k}</dt><dd className="min-w-0 break-words text-right font-medium text-zinc-100">{v}</dd></div>)}
            </dl>
            <p className="mt-4 flex gap-2 rounded-2xl bg-white/[0.04] p-3.5 text-xs leading-relaxed text-zinc-400"><Info className="mt-0.5 size-4 shrink-0 text-violet-300" />
              {r.data.mode === 'test'
                ? 'This came from a simulated checkout. It proves nothing about payment.'
                : `This page shows what the buyer's receipt says. It cannot prove money arrived. Sellers should match the ${r.data.m === 'mpesa' ? 'M-Pesa receipt code' : 'Paystack reference'} against their own ${r.data.m === 'mpesa' ? 'M-Pesa statement' : 'Paystack dashboard'} before handing over anything.`}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button className="btn-ghost" onClick={() => downloadReceipt(receiptToOrder(r.data)).catch(() => toast('Could not create the image', 'error'))}><Receipt className="size-4" /> Receipt image</button>
              {mine && <button className="btn-primary" onClick={async () => { const ok = await getOrderStore().add(receiptToOrder(r.data)); toast(ok ? 'Added to your earnings' : 'Already in your earnings', ok ? 'success' : 'info'); }}><FilePlus2 className="size-4" /> Add to earnings</button>}
            </div>
          </Card>
        )}
        <p className="text-center"><a className="text-xs text-zinc-500 underline" href={location.pathname}>Open PrimePass</a></p>
      </main>
    </div>
  );
}
