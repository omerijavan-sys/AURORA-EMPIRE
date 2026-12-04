import { useRef } from 'react';
import type { Peaks } from '../hooks/useTelemetry';

const C = 100;
const PER_G = 68; // px per 1 G
const f = (n: number) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(2);

export function GBall({ gLong, gLat, peaks }: { gLong: number; gLat: number; peaks: Peaks }) {
  const trail = useRef<[number, number][]>([]);
  const clamp = (n: number) => Math.max(-1.3, Math.min(1.3, n));
  const x = C + clamp(gLat) * PER_G;
  const y = C - clamp(gLong) * PER_G;
  trail.current.push([x, y]);
  if (trail.current.length > 22) trail.current.shift();
  const mag = Math.hypot(gLat, gLong);
  return (
    <div className="glass flex h-full min-h-0 w-full flex-col p-3">
      <div className="mono flex items-center justify-between text-[10px] font-bold tracking-[0.2em] text-white/50">
        <span>G-FORCE</span>
        <span style={{ color: 'var(--a2)' }}>{mag.toFixed(2)} G</span>
      </div>
      <div className="min-h-0 flex-1">
        <svg viewBox="0 0 200 200" className="h-full w-full">
          <circle cx={C} cy={C} r={PER_G * 1.3} fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.12)" />
          <circle cx={C} cy={C} r={PER_G} fill="none" stroke="rgba(255,255,255,0.18)" />
          <circle cx={C} cy={C} r={PER_G / 2} fill="none" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 4" />
          <line x1={C - 92} y1={C} x2={C + 92} y2={C} stroke="rgba(255,255,255,0.14)" />
          <line x1={C} y1={C - 92} x2={C} y2={C + 92} stroke="rgba(255,255,255,0.14)" />
          <text x={C} y={9} textAnchor="middle" fill="#9fb4c8" fontSize={9} className="mono">ACCEL</text>
          <text x={C} y={197} textAnchor="middle" fill="#9fb4c8" fontSize={9} className="mono">BRAKE</text>
          <text x={4} y={C - 4} fill="#9fb4c8" fontSize={9} className="mono">L</text>
          <text x={190} y={C - 4} fill="#9fb4c8" fontSize={9} className="mono">R</text>
          {trail.current.map(([tx, ty], i, a) => (
            <circle key={i} cx={tx} cy={ty} r={2 + (i / a.length) * 4} fill="var(--a1)" opacity={(i / a.length) * 0.45} />
          ))}
          <line x1={C} y1={C} x2={x} y2={y} stroke="var(--a2)" strokeOpacity={0.5} strokeWidth={1.5} />
          <circle cx={x} cy={y} r={11} fill="var(--a1)" opacity={0.3} />
          <circle cx={x} cy={y} r={7} fill="#fff" className="glow" />
        </svg>
      </div>
      <div className="mono mt-1 grid grid-cols-2 gap-x-2 text-[10.5px] text-white/60">
        <span>LONG <b className="text-white">{f(gLong)}</b></span>
        <span>LAT <b className="text-white">{f(gLat)}</b></span>
        <span className="whitespace-nowrap text-[9px] text-white/40">▲ {peaks.accel.toFixed(1)} ▼ {peaks.brake.toFixed(1)}</span>
        <span className="whitespace-nowrap text-[9px] text-white/40">◀ {peaks.left.toFixed(1)} ▶ {peaks.right.toFixed(1)}</span>
      </div>
    </div>
  );
}
