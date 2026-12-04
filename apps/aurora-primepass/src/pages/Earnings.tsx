import { useMemo, useState } from 'react';
import { CircleDollarSign, Download, FilePlus2, FlaskConical, Receipt, Trash2, TrendingUp } from 'lucide-react';
import type { Studio } from '../hooks/useStudio';
import type { Currency } from '../types';
import { fmtDate, money } from '../lib/format';
import { getOrderStore } from '../lib/orders';
import { saveBlob } from '../lib/files';
import { downloadReceipt, readReceipt, receiptToOrder } from '../lib/receipt';
import { Badge, Card, CardHeader, Segmented, toast } from '../components/ui';

type Filter = 'live' | 'test' | 'all';

export function Earnings({ studio }: { studio: Studio }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [paste, setPaste] = useState('');
  const mine = useMemo(() => studio.orders.filter((o) => o.sellerId === studio.sellerId), [studio.orders, studio.sellerId]);
  const rows = mine.filter((o) => filter === 'all' || o.mode === filter);
  const weekAgo = Date.now() - 7 * 86_400_000;

  const sum = (cur: Currency, since = 0) => rows.filter((o) => o.currency === cur && new Date(o.createdAt).getTime() >= since).reduce((s, o) => s + o.amount, 0);
  const usd = sum('USD');
  const hasTest = mine.some((o) => o.mode === 'test');

  const importReceipt = async () => {
    const r = await readReceipt(paste);
    if (!r.ok) return toast('That is not a PrimePass receipt link', 'error');
    if (r.data.sid !== studio.sellerId) return toast('That receipt is for a different seller ID, so it was not added', 'error');
    if (!r.intact) return toast('That receipt does not match its checksum. It may have been edited.', 'error');
    const ok = await getOrderStore().add(receiptToOrder(r.data));
    await studio.refreshOrders();
    toast(ok ? 'Receipt added to your earnings' : 'That receipt is already here', ok ? 'success' : 'info');
    if (ok) setPaste('');
  };

  const csv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['reference', 'date', 'item', 'milestone', 'amount', 'currency', 'charged_kes', 'method', 'provider_ref', 'buyer_phone', 'mode'];
    const lines = rows.map((o) => [o.ref, o.createdAt, o.title, o.milestone?.title, o.amount, o.currency, o.chargedKes, o.method, o.providerRef, o.buyerPhone, o.mode].map(esc).join(','));
    void saveBlob(new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' }), 'primepass-orders.csv', 'PrimePass orders').catch(() => toast('Could not export', 'error'));
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader icon={TrendingUp} title="Earnings" subtitle="Orders recorded on this device"
          action={<Segmented<Filter> label="Order mode" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'live', label: 'Live' }, { value: 'test', label: 'Test' }]} />} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="KSh total" value={money(sum('KES'), 'KES')} accent />
          <Stat label="USD total" value={money(usd, 'USD')} />
          <Stat label="Orders" value={String(rows.length)} />
          <Stat label="Last 7 days" value={`${money(sum('KES', weekAgo), 'KES')}${sum('USD', weekAgo) ? ` + ${money(sum('USD', weekAgo), 'USD')}` : ''}`} />
        </div>
        {hasTest && filter !== 'live' && <p className="mt-4 flex items-center gap-2 rounded-2xl bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200"><FlaskConical className="size-4 shrink-0" /> Totals include TEST orders. No money moved for those. Switch to Live to see real sales only.</p>}
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">Without a server, an order is recorded on the device where the buyer paid. To collect orders from buyers' phones, ask them for their receipt link and add it below, or connect your payment server and Supabase (see README).</p>
      </Card>

      <Card>
        <CardHeader icon={FilePlus2} title="Add a buyer's receipt" subtitle="Paste the receipt link a buyer sent you" />
        <div className="flex gap-2">
          <input className="field min-w-0 flex-1" placeholder="…?verify=…" value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Receipt link" />
          <button className="btn-primary" disabled={!paste.trim()} onClick={importReceipt}>Add</button>
        </div>
        <p className="mt-2 text-[11px] text-zinc-500">Before releasing anything, check the M-Pesa or Paystack reference in your own statement. A receipt link only shows what the buyer's device recorded.</p>
      </Card>

      <Card>
        <CardHeader icon={CircleDollarSign} title="Orders" subtitle={`${rows.length} shown`} action={<button className="btn-ghost !py-2" onClick={csv} disabled={!rows.length}><Download className="size-4" /> CSV</button>} />
        {!rows.length ? <p className="text-sm text-zinc-500">No orders yet. Open one of your links with Preview and complete a test payment to see it here.</p> : (
          <ul className="divide-y divide-white/5">
            {rows.map((o) => (
              <li key={o.ref} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100">{o.title}{o.milestone && <span className="text-zinc-500"> · {o.milestone.title}</span>}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    <span className="font-mono text-amber-200/80">{o.ref}</span><span>{fmtDate(o.createdAt)}</span><span>{o.method === 'mpesa' ? 'M-Pesa' : 'Card'}</span>
                    {o.mode === 'test' && <Badge tone="amber">TEST</Badge>}
                  </div>
                </div>
                <p className="tabular shrink-0 text-sm font-semibold text-emerald-300">+{money(o.amount, o.currency)}</p>
                <button className="rounded-full p-2 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label={`Download receipt ${o.ref}`} onClick={() => downloadReceipt(o).catch(() => toast('Could not create the receipt', 'error'))}><Receipt className="size-4" /></button>
                <button className="rounded-full p-2 text-zinc-600 hover:bg-rose-500/10 hover:text-rose-300" aria-label={`Delete ${o.ref}`} onClick={async () => { await getOrderStore().remove(o.ref); await studio.refreshOrders(); }}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="glass-inset min-w-0 rounded-2xl p-3.5">
      <p className="label !mb-1">{label}</p>
      <p className={`tabular break-words text-lg font-bold leading-tight ${accent ? 'bg-gradient-to-r from-violet-200 to-amber-200 bg-clip-text text-transparent' : 'text-zinc-100'}`}>{value}</p>
    </div>
  );
}
