import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, Copy, X, type LucideIcon } from 'lucide-react';

/* ------------------------------- toasts ------------------------------- */
type Tone = 'success' | 'error' | 'info';
interface Toast { id: number; message: string; tone: Tone }
let toasts: Toast[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function toast(message: string, tone: Tone = 'info') {
  const id = Date.now() + Math.random();
  toasts = [...toasts.slice(-2), { id, message, tone }];
  emit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, 4200);
}
export function Toasts() {
  const list = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="glass animate-rise pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl bg-[#0b0b10]/85 px-4 py-3 text-sm">
          <span className={`size-2 shrink-0 rounded-full ${t.tone === 'success' ? 'bg-emerald-400' : t.tone === 'error' ? 'bg-rose-400' : 'bg-violet-400'}`} />
          <span className="text-zinc-200">{t.message}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------- layout ------------------------------- */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`glass animate-rise min-w-0 rounded-[28px] p-5 sm:p-6 ${className}`}>{children}</section>;
}

export function CardHeader({ icon: Icon, title, subtitle, action }: { icon: LucideIcon; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-400/25 to-amber-300/10 text-violet-200 ring-1 ring-white/10"><Icon className="size-5" /></span>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold tracking-tight text-zinc-50">{title}</h2>
          {subtitle && <p className="text-xs text-zinc-500">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label, className = '' }: { value: T; options: { value: T; label: ReactNode; disabled?: boolean }[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <div className={`glass-inset inline-flex rounded-full p-1 ${className}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} role="radio" aria-checked={o.value === value} disabled={o.disabled} onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-30 ${o.value === value ? 'bg-white/15 text-white shadow' : 'text-zinc-400 hover:text-zinc-200'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="glass animate-sheet pb-safe max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[32px] bg-[#0b0b10]/90 p-5 sm:rounded-[32px] sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15 sm:hidden" />
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10" aria-label="Close"><X className="size-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({ icon: Icon, children, tone = 'violet', title }: { icon?: LucideIcon; children: ReactNode; tone?: 'violet' | 'gold' | 'amber' | 'green' | 'rose' | 'zinc'; title?: string }) {
  const t = {
    violet: 'bg-violet-400/10 text-violet-200 ring-violet-300/25',
    gold: 'bg-amber-300/10 text-amber-200 ring-amber-300/30',
    amber: 'bg-amber-400/15 text-amber-300 ring-amber-400/40',
    green: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25',
    rose: 'bg-rose-400/10 text-rose-300 ring-rose-400/25',
    zinc: 'bg-white/5 text-zinc-300 ring-white/10',
  }[tone];
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${t}`}>
      {Icon && <Icon className="size-3.5" />}{children}
    </span>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className={`btn-ghost !py-2 ${className}`} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); }
      catch { toast('Copy blocked: select the text and copy it manually', 'error'); }
    }}>
      {done ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />}{done ? 'Copied' : label}
    </button>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={size} height={size} className="rounded-xl ring-1 ring-white/10" />;
}

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <Logo />
      <div className="leading-tight">
        <p className="bg-gradient-to-r from-violet-300 to-amber-200 bg-clip-text text-[15px] font-extrabold tracking-[0.2em] text-transparent">PRIMEPASS</p>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">PrimegramX × Aurora Empire</p>
      </div>
    </div>
  );
}
