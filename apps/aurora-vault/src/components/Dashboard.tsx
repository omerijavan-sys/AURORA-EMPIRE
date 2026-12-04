import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, FileImage, FileText, Flame, Hourglass, Layers, Lock, PieChart, Receipt, Sparkles, Wallet } from 'lucide-react';
import type { Vault } from '../hooks/useVault';
import { computeRunway, dailyFlow, inRange, startOfDay, topCategories, totals } from '../utils/analytics';
import { exportSummaryPdf, exportSummaryPng } from '../utils/exportSummary';
import { fmtDate, fmtDateTime, ksh } from '../utils/format';
import { FlowChart } from './FlowChart';
import { CardHeader, EmptyState, GlassCard, Segmented, TypeBadge } from './ui';
import type { Notify } from '../hooks/useVault';

export function Dashboard({ vault, notify, onGoParse }: { vault: Vault; notify: Notify; onGoParse: () => void }) {
  const { transactions, goals, settings } = vault;
  const all = useMemo(() => totals(transactions), [transactions]);
  const flow = useMemo(() => dailyFlow(transactions, 7), [transactions]);
  const runway = useMemo(() => computeRunway(transactions, goals, settings), [transactions, goals, settings]);
  const monthTx = useMemo(() => inRange(transactions, new Date(startOfDay(new Date()).getTime() - 29 * 86_400_000)), [transactions]);
  const cats = useMemo(() => topCategories(monthTx, 5), [monthTx]);

  if (!transactions.length) {
    return (
      <div className="space-y-4">
        <BalanceHero net={0} inflow={0} outflow={0} fees={0} locked={runway.locked} mpesa={null} />
        <EmptyState
          icon={Sparkles}
          title="Your vault is empty"
          hint="Paste your M-Pesa confirmation messages (or load 6 demo SMS) to light up your cash flow, runway and spending insights."
          action={<button className="btn-primary" onClick={onGoParse}>Parse M-Pesa SMS</button>}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="min-w-0 space-y-4 lg:col-span-3">
        <BalanceHero net={all.net} inflow={all.inflow} outflow={all.outflow} fees={all.fees} locked={runway.locked} mpesa={runway.cashSource === 'mpesa' ? runway.cash : null} />
        <FlowChart data={flow} />
        <RecentActivity vault={vault} />
      </div>
      <div className="min-w-0 space-y-4 lg:col-span-2">
        <RunwayCard vault={vault} />
        <TopCategoriesCard cats={cats} />
        <ExportCard vault={vault} notify={notify} />
      </div>
    </div>
  );
}

function BalanceHero({ net, inflow, outflow, fees, locked, mpesa }: { net: number; inflow: number; outflow: number; fees: number; locked: number; mpesa: number | null }) {
  return (
    <GlassCard className="relative overflow-hidden">
      <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-emerald-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-20 left-10 size-56 rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="relative">
        <div className="flex items-center justify-between">
          <span className="label !mb-0 flex items-center gap-2"><Wallet className="size-3.5" /> Net Balance</span>
          {mpesa !== null && (
            <span className="glass-inset tabular rounded-full px-3 py-1 text-[11px] font-semibold text-zinc-300">M-Pesa {ksh(mpesa)}</span>
          )}
        </div>
        <p className={`tabular mt-2 text-4xl font-bold tracking-tight sm:text-5xl ${net >= 0 ? 'bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-transparent' : 'text-rose-300'}`}>
          {ksh(net, { decimals: true })}
        </p>
        <p className="mt-1 text-xs text-zinc-500">All-time inflow − outflow − M-Pesa fees</p>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Chip icon={ArrowDownLeft} label="Inflow" value={ksh(inflow)} tone="text-emerald-300" />
          <Chip icon={ArrowUpRight} label="Outflow" value={ksh(outflow)} tone="text-rose-300" />
          <Chip icon={Receipt} label="Fees" value={ksh(fees)} tone="text-amber-300" />
          <Chip icon={Lock} label="In Jars" value={ksh(locked)} tone="text-cyan-300" />
        </div>
      </div>
    </GlassCard>
  );
}

function Chip({ icon: Icon, label, value, tone }: { icon: typeof Wallet; label: string; value: string; tone: string }) {
  return (
    <div className="glass-inset rounded-2xl px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        <Icon className={`size-3.5 ${tone}`} /> {label}
      </div>
      <div className="tabular mt-0.5 truncate text-sm font-semibold text-zinc-100">{value}</div>
    </div>
  );
}

function RunwayCard({ vault }: { vault: Vault }) {
  const { transactions, goals, settings, updateSettings } = vault;
  const r = useMemo(() => computeRunway(transactions, goals, settings), [transactions, goals, settings]);
  const [draft, setDraft] = useState(settings.cashOverride?.toString() ?? '');
  const days = r.runwayDays;
  const finite = Number.isFinite(days);
  const health = !finite || days >= 90 ? 'emerald' : days >= 30 ? 'amber' : 'rose';
  const bar = { emerald: 'from-emerald-400 to-cyan-400', amber: 'from-amber-400 to-orange-400', rose: 'from-rose-500 to-pink-400' }[health];
  const pct = finite ? Math.min(1, days / 180) : 1;

  const commit = () => {
    const v = draft.trim() === '' ? null : Number(draft.replace(/,/g, ''));
    if (v !== null && (!Number.isFinite(v) || v < 0)) return;
    void updateSettings({ cashOverride: v });
  };

  return (
    <GlassCard>
      <CardHeader
        icon={Flame}
        title="Daily Burn & Runway"
        subtitle={`Based on the last ${r.windowDays} days`}
        action={
          <Segmented
            label="Burn window"
            value={settings.burnWindow}
            onChange={(v) => updateSettings({ burnWindow: v })}
            options={[{ value: 7, label: '7d' }, { value: 14, label: '14d' }, { value: 30, label: '30d' }]}
          />
        }
      />
      <div className="grid grid-cols-2 gap-3">
        <div className="glass-inset rounded-2xl p-3.5">
          <p className="label">Daily burn</p>
          <p className="tabular text-xl font-bold text-rose-300">{ksh(r.dailyBurn)}</p>
          <p className="text-[11px] text-zinc-500">avg income {ksh(r.dailyIncome)}/day</p>
        </div>
        <div className="glass-inset rounded-2xl p-3.5">
          <p className="label flex items-center gap-1"><Hourglass className="size-3" /> Runway</p>
          <p className="tabular text-xl font-bold">{finite ? `${Math.floor(days)} days` : '∞'}</p>
          <p className="text-[11px] text-zinc-500">{r.runoutDate ? `until ~${fmtDate(r.runoutDate)}` : 'no spending recorded'}</p>
        </div>
      </div>
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/5" aria-hidden>
        <div className={`h-full rounded-full bg-gradient-to-r ${bar} transition-all duration-700`} style={{ width: `${Math.max(3, pct * 100)}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] font-medium text-zinc-600"><span>0</span><span>30d</span><span>90d</span><span>180d+</span></div>

      <div className={`mt-4 rounded-2xl px-3.5 py-2.5 text-xs ${r.netDaily >= 0 ? 'bg-emerald-400/10 text-emerald-200' : 'bg-rose-400/10 text-rose-200'}`}>
        {r.netDaily >= 0
          ? `Cash-flow positive: you're adding ~${ksh(r.netDaily)} per day.`
          : `Net drain of ~${ksh(-r.netDaily)}/day. Cut ${ksh(Math.ceil(-r.netDaily * 30))} a month to break even.`}
      </div>

      <label className="mt-4 block">
        <span className="label">Cash on hand</span>
        <div className="flex gap-2">
          <input
            className="field tabular"
            inputMode="decimal"
            placeholder={`${r.cashSource === 'mpesa' ? 'Latest M-Pesa balance' : 'Net flow'}: ${Math.round(r.cash).toLocaleString()}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
          />
          {settings.cashOverride !== null && (
            <button className="btn-ghost shrink-0" onClick={() => { setDraft(''); void updateSettings({ cashOverride: null }); }}>Auto</button>
          )}
        </div>
        <span className="mt-1 block text-[11px] text-zinc-500">
          Using {r.cashSource === 'manual' ? 'your manual figure' : r.cashSource === 'mpesa' ? 'the latest M-Pesa balance from your SMS' : 'net cash flow'} · {ksh(r.locked)} locked in jars is excluded.
        </span>
      </label>
    </GlassCard>
  );
}

const CAT_COLORS = ['from-emerald-400 to-cyan-400', 'from-cyan-400 to-sky-400', 'from-violet-400 to-fuchsia-400', 'from-amber-400 to-orange-400', 'from-rose-400 to-pink-400'];

function TopCategoriesCard({ cats }: { cats: ReturnType<typeof topCategories> }) {
  return (
    <GlassCard>
      <CardHeader icon={PieChart} title="Top Spending Categories" subtitle="Last 30 days, incl. fees" />
      {!cats.length ? (
        <p className="text-sm text-zinc-500">No spending in the last 30 days.</p>
      ) : (
        <ul className="space-y-3.5">
          {cats.map((c, i) => (
            <li key={c.category}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium text-zinc-200">{c.category}</span>
                <span className="tabular shrink-0 text-zinc-400">
                  {ksh(c.amount)} <span className="text-zinc-600">· {Math.round(c.share * 100)}%</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/5">
                <div className={`h-full rounded-full bg-gradient-to-r ${CAT_COLORS[i % CAT_COLORS.length]}`} style={{ width: `${Math.max(4, c.share * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

function RecentActivity({ vault }: { vault: Vault }) {
  const recent = vault.transactions.slice(0, 6);
  return (
    <GlassCard>
      <CardHeader icon={Layers} title="Recent Activity" subtitle={`${vault.transactions.length} transactions in vault`} />
      <ul className="divide-y divide-white/5">
        {recent.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-zinc-100">{t.counterparty}</p>
              <div className="mt-1 flex items-center gap-2">
                <TypeBadge type={t.type} />
                <span className="truncate text-[11px] text-zinc-500">{fmtDateTime(t.date)}</span>
              </div>
            </div>
            <span className={`tabular shrink-0 text-sm font-semibold ${t.type === 'Inflow' ? 'text-emerald-300' : 'text-zinc-200'}`}>
              {t.type === 'Inflow' ? '+' : '−'}{ksh(t.amount)}
            </span>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

function ExportCard({ vault, notify }: { vault: Vault; notify: Notify }) {
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const run = async (kind: 'png' | 'pdf') => {
    setBusy(kind);
    try {
      const input = { transactions: vault.transactions, goals: vault.goals, settings: vault.settings, periodDays: period };
      await (kind === 'png' ? exportSummaryPng(input) : exportSummaryPdf(input));
      notify(`Financial summary exported as ${kind.toUpperCase()}`, 'success');
    } catch (e) {
      notify(`Export failed: ${(e as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };
  return (
    <GlassCard>
      <CardHeader icon={Download} title="Financial Summary" subtitle="Profit report for your records or lender" />
      <label className="block">
        <span className="label">Business name</span>
        <input className="field" defaultValue={vault.settings.businessName} onBlur={(e) => vault.updateSettings({ businessName: e.target.value.trim() || 'My Hustle' })} />
      </label>
      <div className="mt-4 flex items-center justify-between">
        <span className="label !mb-0">Period</span>
        <Segmented label="Report period" value={period} onChange={setPeriod} options={[{ value: 7, label: '7d' }, { value: 30, label: '30d' }, { value: 90, label: '90d' }]} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button className="btn-primary" disabled={!!busy} onClick={() => run('pdf')}>
          <FileText className="size-4" /> {busy === 'pdf' ? 'Building…' : 'Export PDF'}
        </button>
        <button className="btn-ghost" disabled={!!busy} onClick={() => run('png')}>
          <FileImage className="size-4" /> {busy === 'png' ? 'Rendering…' : 'Export PNG'}
        </button>
      </div>
    </GlassCard>
  );
}
