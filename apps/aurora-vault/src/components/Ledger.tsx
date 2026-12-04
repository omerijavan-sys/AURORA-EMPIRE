import { useMemo, useState } from 'react';
import { BookOpen, Plus, Search, Trash2 } from 'lucide-react';
import type { Vault, Notify } from '../hooks/useVault';
import { TX_TYPES, type TxType } from '../types';
import { fmtDateTime, ksh } from '../utils/format';
import { CardHeader, EmptyState, GlassCard, Modal, TypeBadge } from './ui';

const CATEGORIES = ['Income', 'Sales', 'Groceries', 'Food & Drinks', 'Transport & Fuel', 'Utilities', 'Hosting & Tech', 'Rent & Housing', 'Stock / Inventory', 'Salaries', 'Health', 'Education', 'Airtime & Data', 'Transfers', 'Shopping', 'Bills', 'Other'];

export function Ledger({ vault, notify }: { vault: Vault; notify: Notify }) {
  const [filter, setFilter] = useState<TxType | 'All'>('All');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return vault.transactions.filter(
      (t) =>
        (filter === 'All' || t.type === filter) &&
        (!needle || `${t.counterparty} ${t.code} ${t.category} ${t.account ?? ''}`.toLowerCase().includes(needle)),
    );
  }, [vault.transactions, filter, q]);

  const allCategories = useMemo(() => [...new Set([...CATEGORIES, ...vault.transactions.map((t) => t.category)])].sort(), [vault.transactions]);

  return (
    <GlassCard>
      <CardHeader
        icon={BookOpen}
        title="Ledger"
        subtitle={`${rows.length} of ${vault.transactions.length} transactions`}
        action={
          <button className="btn-primary" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Cash entry
          </button>
        }
      />
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
        <input className="field pl-11" placeholder="Search name, code, category…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search transactions" />
      </div>
      <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
        {(['All', ...TX_TYPES] as const).map((t) => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${filter === t ? 'bg-white text-obsidian' : 'glass-inset text-zinc-400 hover:text-zinc-200'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {!rows.length ? (
        <EmptyState icon={BookOpen} title="No transactions" hint="Import M-Pesa SMS or add a cash entry." />
      ) : (
        <ul className="divide-y divide-white/5">
          {rows.map((t) => (
            <li key={t.id} className="group flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-100">{t.counterparty}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <TypeBadge type={t.type} />
                  <select
                    value={t.category}
                    onChange={(e) => vault.updateTransaction({ ...t, category: e.target.value })}
                    className="max-w-[9rem] truncate rounded-full border-0 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-400 outline-none hover:bg-white/10"
                    aria-label="Category"
                  >
                    {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <span className="text-[11px] text-zinc-500">{fmtDateTime(t.date)}</span>
                  <span className="hidden font-mono text-[11px] text-zinc-600 sm:inline">{t.code}</span>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className={`tabular text-sm font-semibold ${t.type === 'Inflow' ? 'text-emerald-300' : 'text-zinc-100'}`}>
                  {t.type === 'Inflow' ? '+' : '−'}{ksh(t.amount, { decimals: true })}
                </p>
                {t.cost > 0 && <p className="tabular text-[11px] text-amber-300/70">fee {ksh(t.cost, { decimals: true })}</p>}
              </div>
              <button
                className="rounded-full p-2 text-zinc-600 transition hover:bg-rose-500/10 hover:text-rose-300 sm:opacity-0 sm:group-hover:opacity-100"
                onClick={() => vault.deleteTransaction(t.id)}
                aria-label={`Delete ${t.code}`}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {vault.transactions.length > 0 && (
        <div className="mt-5 flex justify-end">
          {confirmClear ? (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              Delete all transactions?
              <button className="btn-danger !py-1.5" onClick={async () => { await vault.clearTransactions(); setConfirmClear(false); notify('Ledger cleared', 'info'); }}>Yes, clear</button>
              <button className="btn-ghost !py-1.5" onClick={() => setConfirmClear(false)}>Cancel</button>
            </div>
          ) : (
            <button className="btn-danger !py-1.5 text-xs" onClick={() => setConfirmClear(true)}>Clear ledger</button>
          )}
        </div>
      )}

      <ManualEntry open={adding} onClose={() => setAdding(false)} vault={vault} notify={notify} categories={allCategories} />
    </GlassCard>
  );
}

function ManualEntry({ open, onClose, vault, notify, categories }: { open: boolean; onClose: () => void; vault: Vault; notify: Notify; categories: string[] }) {
  const [type, setType] = useState<TxType>('Inflow');
  const [amount, setAmount] = useState('');
  const [who, setWho] = useState('');
  const [category, setCategory] = useState('Sales');
  const [date, setDate] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
  const amt = Number(amount.replace(/,/g, ''));
  const valid = amt > 0 && who.trim().length > 0;

  const save = async () => {
    if (!valid) return;
    const res = await vault.addManual({
      amount: Math.round(amt * 100) / 100,
      cost: 0,
      counterparty: who.trim(),
      date: new Date(date).toISOString(),
      type,
      channel: 'manual',
      category,
    });
    if (res) {
      notify('Cash entry added', 'success');
      setAmount('');
      setWho('');
      onClose();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Add cash entry">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {TX_TYPES.map((t) => (
            <button key={t} onClick={() => setType(t)} className={`rounded-2xl px-3 py-2 text-xs font-semibold transition ${type === t ? 'bg-white text-obsidian' : 'glass-inset text-zinc-400'}`}>
              {t}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="label">Amount (KSh)</span>
          <input className="field tabular" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus />
        </label>
        <label className="block">
          <span className="label">{type === 'Inflow' ? 'From / description' : 'Paid to / description'}</span>
          <input className="field" value={who} onChange={(e) => setWho(e.target.value)} placeholder={type === 'Inflow' ? 'Walk-in customer' : 'Supplier'} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="label">Category</span>
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">Date</span>
            <input className="field" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <button className="btn-primary w-full" disabled={!valid} onClick={save}>Save entry</button>
      </div>
    </Modal>
  );
}
