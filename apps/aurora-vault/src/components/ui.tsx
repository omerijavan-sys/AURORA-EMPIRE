import { useEffect, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import type { GoalColor, TxType } from '../types';

export function GlassCard({ children, className = '', as: Tag = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' }) {
  return <Tag className={`glass animate-rise min-w-0 rounded-[28px] p-5 sm:p-6 ${className}`}>{children}</Tag>;
}

export function CardHeader({ icon: Icon, title, subtitle, action }: { icon: LucideIcon; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400/20 to-cyan-400/10 text-emerald-300 ring-1 ring-white/10">
          <Icon className="size-5" />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-zinc-50">{title}</h2>
          {subtitle && <p className="text-xs text-zinc-500">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
  );
}

export const TYPE_STYLES: Record<TxType, { badge: string; dot: string; short: string }> = {
  Inflow: { badge: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25', dot: 'bg-emerald-400', short: 'Inflow' },
  Expense: { badge: 'bg-rose-400/10 text-rose-300 ring-rose-400/25', dot: 'bg-rose-400', short: 'Expense' },
  'Airtime/Data': { badge: 'bg-violet-400/10 text-violet-300 ring-violet-400/25', dot: 'bg-violet-400', short: 'Airtime/Data' },
  'Pochi/Till Transfer': { badge: 'bg-cyan-400/10 text-cyan-300 ring-cyan-400/25', dot: 'bg-cyan-400', short: 'Pochi/Till' },
};

export function TypeBadge({ type }: { type: TxType }) {
  const s = TYPE_STYLES[type];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${s.badge}`}>
      <span className={`size-1.5 rounded-full ${s.dot}`} />
      {s.short}
    </span>
  );
}

export const GOAL_COLORS: Record<GoalColor, { stroke: string; from: string; to: string; text: string; swatch: string }> = {
  emerald: { stroke: '#34d399', from: '#34d399', to: '#22d3ee', text: 'text-emerald-300', swatch: 'bg-emerald-400' },
  cyan: { stroke: '#22d3ee', from: '#22d3ee', to: '#60a5fa', text: 'text-cyan-300', swatch: 'bg-cyan-400' },
  violet: { stroke: '#a78bfa', from: '#a78bfa', to: '#f0abfc', text: 'text-violet-300', swatch: 'bg-violet-400' },
  amber: { stroke: '#fbbf24', from: '#fbbf24', to: '#fb923c', text: 'text-amber-300', swatch: 'bg-amber-400' },
  rose: { stroke: '#fb7185', from: '#fb7185', to: '#f472b6', text: 'text-rose-300', swatch: 'bg-rose-400' },
};

export function ProgressRing({ value, color = 'emerald', size = 96, stroke = 9, children }: { value: number; color?: GoalColor; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  const id = `ring-${color}`;
  const col = GOAL_COLORS[color];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`${Math.round(pct * 100)}% complete`}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={col.from} />
            <stop offset="100%" stopColor={col.to} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)', filter: `drop-shadow(0 0 6px ${col.stroke}66)` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, hint, action }: { icon: LucideIcon; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="glass-inset flex flex-col items-center gap-2 rounded-3xl px-6 py-10 text-center">
      <Icon className="size-7 text-zinc-600" />
      <p className="text-sm font-medium text-zinc-300">{title}</p>
      {hint && <p className="max-w-xs text-xs text-zinc-500">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="glass animate-rise w-full max-w-md rounded-[28px] bg-[#0b0b10]/80 p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="glass-inset inline-flex rounded-full p-1" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${o.value === value ? 'bg-white/15 text-white shadow' : 'text-zinc-400 hover:text-zinc-200'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
