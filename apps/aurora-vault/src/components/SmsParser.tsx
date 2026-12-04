import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, MessageSquareText, Sparkles, Trash2, Wand2 } from 'lucide-react';
import type { Vault } from '../hooks/useVault';
import { parseMpesaSms } from '../utils/mpesaParser';
import { buildSampleSms } from '../utils/sampleSms';
import { fmtDateTime, ksh } from '../utils/format';
import { CardHeader, GlassCard, TypeBadge } from './ui';
import type { Notify } from '../hooks/useVault';
import { TX_TYPES } from '../types';

export function SmsParser({ vault, notify, onImported }: { vault: Vault; notify: Notify; onImported: () => void }) {
  const [text, setText] = useState('');
  const [importing, setImporting] = useState(false);
  const result = useMemo(() => parseMpesaSms(text), [text]);
  const existing = useMemo(() => new Set(vault.transactions.map((t) => t.code)), [vault.transactions]);
  const fresh = result.transactions.filter((t) => !existing.has(t.code));

  const counts = useMemo(() => {
    const m = Object.fromEntries(TX_TYPES.map((t) => [t, 0])) as Record<(typeof TX_TYPES)[number], number>;
    result.transactions.forEach((t) => (m[t.type] += 1));
    return m;
  }, [result]);

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      setText((t) => (t ? `${t}\n\n${clip}` : clip));
    } catch {
      notify('Clipboard access blocked — long-press the box and paste instead', 'info');
    }
  };

  const doImport = async () => {
    setImporting(true);
    const res = await vault.importTransactions(fresh);
    setImporting(false);
    if (!res) return;
    notify(`Imported ${res.inserted.length} transaction${res.inserted.length === 1 ? '' : 's'}${res.duplicates ? ` · ${res.duplicates} duplicate skipped` : ''}`, 'success');
    setText('');
    onImported();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <GlassCard className="lg:col-span-2">
        <CardHeader icon={MessageSquareText} title="Smart M-Pesa SMS Parser" subtitle="Paste one or many confirmation messages" />
        <textarea
          className="field min-h-[260px] resize-y font-mono text-[12.5px] leading-relaxed"
          placeholder={'e.g.\nTLC4H7J2PQ Confirmed.You have received Ksh18,500.00 from KEVIN OTIENO 0712***890 on 28/11/26 at 9:42 AM New M-PESA balance is Ksh21,980.50…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          aria-label="M-Pesa SMS messages"
        />
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button className="btn-ghost" onClick={() => setText(buildSampleSms().join('\n\n'))}>
            <Sparkles className="size-4 text-emerald-300" /> Demo
          </button>
          <button className="btn-ghost" onClick={paste}>
            <ClipboardPaste className="size-4" /> Paste
          </button>
          <button className="btn-ghost" onClick={() => setText('')} disabled={!text}>
            <Trash2 className="size-4" /> Clear
          </button>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
          Parsing happens on your device — messages never leave your browser. Supports received, send money, Pochi la Biashara,
          Buy Goods tills, Paybill, airtime, data bundles and agent withdrawals. Duplicate codes are skipped automatically.
        </p>
      </GlassCard>

      <GlassCard className="lg:col-span-3">
        <CardHeader
          icon={Wand2}
          title="Parsed Preview"
          subtitle={text ? `${result.transactions.length} parsed · ${result.failures.length} skipped` : 'Live preview as you paste'}
          action={
            <button className="btn-primary" disabled={!fresh.length || importing} onClick={doImport}>
              <CheckCircle2 className="size-4" />
              {importing ? 'Importing…' : `Import ${fresh.length || ''}`}
            </button>
          }
        />
        {result.transactions.length > 0 && (
          <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
            {TX_TYPES.map((t) => (
              <div key={t} className="glass-inset flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3">
                <TypeBadge type={t} />
                <span className="tabular text-xs font-semibold text-zinc-300">{counts[t]}</span>
              </div>
            ))}
          </div>
        )}

        {!text && (
          <div className="glass-inset rounded-3xl px-6 py-12 text-center text-sm text-zinc-500">
            Tap <span className="font-semibold text-emerald-300">Demo</span> to load 6 sample Kenyan M-Pesa messages.
          </div>
        )}

        <ul className="space-y-2.5">
          {result.transactions.map((t) => {
            const dup = existing.has(t.code);
            return (
              <li key={t.code} className={`glass-inset rounded-2xl p-3.5 ${dup ? 'opacity-50' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">{t.counterparty}</p>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                      <span className="font-mono text-zinc-400">{t.code}</span> · {fmtDateTime(t.date)}
                      {t.phone && ` · ${t.phone}`}
                      {t.account && ` · Acc ${t.account}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`tabular text-sm font-bold ${t.type === 'Inflow' ? 'text-emerald-300' : 'text-zinc-100'}`}>
                      {t.type === 'Inflow' ? '+' : '−'}{ksh(t.amount, { decimals: true })}
                    </p>
                    {t.cost > 0 && <p className="tabular text-[11px] text-amber-300/80">fee {ksh(t.cost, { decimals: true })}</p>}
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <TypeBadge type={t.type} />
                  <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-zinc-400">{t.category}</span>
                  {t.balanceAfter !== undefined && <span className="tabular text-[11px] text-zinc-500">bal {ksh(t.balanceAfter)}</span>}
                  {dup && <span className="text-[11px] font-semibold text-zinc-400">Already in vault</span>}
                </div>
              </li>
            );
          })}
        </ul>

        {result.failures.length > 0 && (
          <div className="mt-4 space-y-2">
            {result.failures.map((f, i) => (
              <div key={i} className="flex gap-2.5 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
                <div className="min-w-0">
                  <p className="font-semibold text-amber-200">{f.reason}</p>
                  <p className="mt-0.5 line-clamp-2 break-all font-mono text-zinc-500">{f.raw}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
