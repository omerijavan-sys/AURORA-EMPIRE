/** Small controls for the studio's panels, in Aurora's dark glass look. */
import type { ReactNode } from "react";
import { Diamond } from "lucide-react";

export const Section = ({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) => (
  <section className="mb-4">
    <div className="mb-2 flex items-center justify-between"><h4 className="text-[11px] font-semibold uppercase tracking-wider text-white/50">{title}</h4>{right}</div>
    <div className="space-y-2.5">{children}</div>
  </section>
);

/** A slider that edits live while dragged (one undo step when let go). */
export function Slider({ label, value, min, max, step = 0.01, onLive, onDone, fmt, keyed, onKey }: {
  label: string; value: number; min: number; max: number; step?: number; onLive: (v: number) => void; onDone: () => void;
  fmt?: (v: number) => string; keyed?: boolean | null; onKey?: () => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[11px] text-white/70">
        <span className="flex items-center gap-1.5">
          {onKey && <button type="button" onClick={(e) => { e.preventDefault(); onKey(); }} aria-label={`Keyframe ${label}`} title="Keyframe at the playhead"
            className={`flex h-4 w-4 items-center justify-center rounded ${keyed ? "text-amber-300" : keyed === false ? "text-amber-300/40" : "text-white/35"}`}><Diamond className="h-3 w-3" fill={keyed ? "currentColor" : "none"} /></button>}
          {label}
        </span>
        <span className="tabular-nums text-white/50">{fmt ? fmt(value) : Math.round(value * 100) / 100}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onLive(Number(e.target.value))} onPointerUp={onDone} onKeyUp={onDone} onBlur={onDone}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-fuchsia-400" />
    </label>
  );
}

export const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between text-xs text-white/80">
    <span>{label}</span>
    <span className={`relative h-5 w-9 rounded-full transition ${on ? "bg-fuchsia-500" : "bg-white/15"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${on ? "left-[18px]" : "left-0.5"}`} /></span>
  </button>
);

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; label: string; locked?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-white/80">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="max-w-[60%] rounded-lg border border-white/10 bg-[#15132e] px-2 py-1 text-xs text-white">
        {options.map((o) => <option key={o.v} value={o.v} disabled={o.locked}>{o.label}{o.locked ? " 🔒" : ""}</option>)}
      </select>
    </label>
  );
}

export const Color = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <label className="flex items-center justify-between text-xs text-white/80">
    <span>{label}</span>
    <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-6 w-10 cursor-pointer rounded border border-white/10 bg-transparent" />
  </label>
);

export const Btn = ({ children, onClick, tone = "plain", disabled, title, className = "" }: { children: ReactNode; onClick?: () => void; tone?: "plain" | "main" | "danger"; disabled?: boolean; title?: string; className?: string }) => (
  <button type="button" onClick={onClick} disabled={disabled} title={title}
    className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${tone === "main" ? "bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black" : tone === "danger" ? "bg-rose-500/20 text-rose-100" : "bg-white/10 text-white hover:bg-white/15"} ${className}`}>
    {children}
  </button>
);

export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-center text-xs text-white/50">{children}</p>;

export const Progress = ({ value, label }: { value: number; label?: string }) => (
  <div>
    {label && <p className="mb-1 text-[11px] text-white/60">{label}</p>}
    <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 transition-[width]" style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} /></div>
  </div>
);
