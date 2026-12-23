/** Small controls for the studio: a knob, a slider row and an icon button, all keyboard reachable. */
import { useEffect, useRef, type ReactNode } from "react";

export const btn = "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent";
export const btnOn = "bg-cyan-500/25 text-cyan-100 hover:bg-cyan-500/35";
export const panel = "rounded-lg border border-white/10 bg-[#15151c]";
export const field = "rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs text-zinc-100 outline-none focus:border-cyan-400/60";

export function IconBtn({ label, onClick, active, disabled, children, className = "", danger }: {
  label: string; onClick?: () => void; active?: boolean; disabled?: boolean; children: ReactNode; className?: string; danger?: boolean;
}) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick} disabled={disabled}
      className={`${btn} ${active ? btnOn : ""} ${danger ? "hover:bg-rose-500/20 hover:text-rose-200" : ""} ${className}`}>{children}</button>
  );
}

/** A rotary knob: drag up or down, use the arrow keys, or double-click to reset. */
export function Knob({ label, value, min, max, step = 0.01, reset, onChange, format, size = 30, color = "#22d3ee" }: {
  label: string; value: number; min: number; max: number; step?: number; reset?: number; onChange: (v: number) => void;
  format?: (v: number) => string; size?: number; color?: string;
}) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const f = (value - min) / (max - min);
  const a0 = -135, a = a0 + f * 270;
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const r = size / 2 - 3, c = size / 2;
  const pt = (deg: number) => { const rad = ((deg - 90) * Math.PI) / 180; return `${c + r * Math.cos(rad)} ${c + r * Math.sin(rad)}`; };
  const arc = (from: number, to: number) => `M ${pt(from)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${pt(to)}`;
  return (
    <div className="flex flex-col items-center" title={`${label}: ${format ? format(value) : value.toFixed(2)}`}>
      <div role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={format?.(value)}
        className="cursor-ns-resize touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { y: e.clientY, v: value }; }}
        onPointerMove={(e) => { if (!drag.current) return; onChange(clamp(drag.current.v + ((drag.current.y - e.clientY) / 150) * (max - min))); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onDoubleClick={() => reset !== undefined && onChange(reset)}
        onKeyDown={(e) => { const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); onChange(clamp(value + d * (max - min) / 50)); } }}>
        <svg width={size} height={size}>
          <path d={arc(a0, 135)} stroke="#3f3f46" strokeWidth={3} fill="none" strokeLinecap="round" />
          {f > 0.002 && <path d={arc(a0, a)} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" />}
          <line x1={c} y1={c} x2={pt(a).split(" ")[0]} y2={pt(a).split(" ")[1]} stroke="#e4e4e7" strokeWidth={2} strokeLinecap="round" />
        </svg>
      </div>
      <span className="mt-0.5 text-[9px] uppercase tracking-wide text-zinc-400">{label}</span>
    </div>
  );
}

/** A vertical fader with a level meter beside it. */
export function Fader({ label, value, max = 1.5, onChange, meter, height = 128 }: { label: string; value: number; max?: number; onChange: (v: number) => void; meter?: () => number; height?: number }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!meter) return;
    let raf = 0; let shown = 0;
    const tick = () => { const v = meter(); shown = Math.max(v, shown * 0.9); if (bar.current) bar.current.style.height = `${Math.min(100, shown * 100)}%`; raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [meter]);
  const db = value <= 0.0001 ? "-inf" : `${(20 * Math.log10(value)).toFixed(1)} dB`;
  return (
    <div className="flex items-stretch gap-1" style={{ height }} title={`${label}: ${db}`}>
      <div className="relative h-full w-5">
        {/* turned on its side with a transform (vertical range inputs need newer browsers than the app supports) */}
        <input type="range" aria-label={label} aria-valuetext={db} aria-orientation="vertical" min={0} max={max} step={0.01} value={value}
          onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => onChange(1)}
          className="absolute h-5 -rotate-90 cursor-pointer accent-cyan-400" style={{ width: height, left: 10 - height / 2, top: height / 2 - 10 }} />
      </div>
      {meter && <div className="relative w-1.5 overflow-hidden rounded bg-black/60"><div ref={bar} className="absolute bottom-0 w-full bg-gradient-to-t from-emerald-400 via-yellow-300 to-rose-500" style={{ height: 0 }} /></div>}
    </div>
  );
}
