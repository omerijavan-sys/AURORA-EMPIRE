import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { DayFlow } from '../utils/analytics';
import { compactKsh, ksh } from '../utils/format';
import { CardHeader, GlassCard } from './ui';

/** 7-day grouped bar chart in pure SVG. */
export function FlowChart({ data }: { data: DayFlow[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 240;
  const padL = 44;
  const padB = 30;
  const padT = 12;
  const plotW = W - padL - 8;
  const plotH = H - padB - padT;
  const rawMax = Math.max(1, ...data.flatMap((d) => [d.inflow, d.outflow]));
  const step = niceStep(rawMax / 4);
  const max = step * 4;
  const gw = plotW / data.length;
  const bw = Math.min(22, gw / 3.2);
  const sumIn = data.reduce((s, d) => s + d.inflow, 0);
  const sumOut = data.reduce((s, d) => s + d.outflow, 0);
  const active = hover !== null ? data[hover] : null;

  return (
    <GlassCard>
      <CardHeader
        icon={BarChart3}
        title="7-Day Inflow vs Outflow"
        subtitle={active ? `${active.label}: in ${ksh(active.inflow)} · out ${ksh(active.outflow)}` : 'Outflow includes M-Pesa fees'}
      />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Legend color="bg-emerald-400" label="Inflow" value={sumIn} />
        <Legend color="bg-rose-400" label="Outflow" value={sumOut} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="img" aria-label="Bar chart of daily inflow and outflow over the last seven days">
        <defs>
          <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const y = padT + plotH - (plotH * i) / 4;
          return (
            <g key={i}>
              <line x1={padL} x2={W - 8} y1={y} y2={y} stroke="rgba(255,255,255,0.07)" strokeDasharray={i ? '3 5' : undefined} />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-zinc-500 text-[11px] tabular">
                {compactKsh(step * i)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = padL + gw * i + gw / 2;
          const ih = (d.inflow / max) * plotH;
          const oh = (d.outflow / max) * plotH;
          const dim = hover !== null && hover !== i;
          return (
            <g key={d.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(i)} style={{ opacity: dim ? 0.4 : 1, transition: 'opacity .2s' }}>
              <rect x={padL + gw * i} y={padT} width={gw} height={plotH} fill={hover === i ? 'rgba(255,255,255,0.04)' : 'transparent'} rx={10} />
              <rect x={cx - bw - 2} y={padT + plotH - ih} width={bw} height={Math.max(ih, d.inflow ? 3 : 0)} rx={Math.min(6, bw / 2)} fill="url(#gIn)" />
              <rect x={cx + 2} y={padT + plotH - oh} width={bw} height={Math.max(oh, d.outflow ? 3 : 0)} rx={Math.min(6, bw / 2)} fill="url(#gOut)" />
              <text x={cx} y={H - 8} textAnchor="middle" className={`text-[11px] font-medium ${d.label === 'Today' ? 'fill-emerald-300' : 'fill-zinc-500'}`}>
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </GlassCard>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="glass-inset rounded-2xl px-3.5 py-2.5">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
        <span className={`size-2 rounded-full ${color}`} /> {label}
      </div>
      <div className="tabular mt-0.5 text-base font-semibold">{ksh(value)}</div>
    </div>
  );
}

function niceStep(raw: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}
