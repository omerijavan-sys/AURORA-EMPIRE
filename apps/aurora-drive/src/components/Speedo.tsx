import { SegGroup, segWidth } from './SevenSeg';
import { toUnit } from '../utils/units';
import type { Unit } from '../utils/units';

const CX = 200;
const CY = 205;
const R = 160;
const START = 135;
const SWEEP = 270;
const pt = (deg: number, r: number): [number, number] => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)];
const arc = (a0: number, a1: number, r: number) => {
  const [x0, y0] = pt(a0, r);
  const [x1, y1] = pt(a1, r);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

interface Props {
  kmh: number;
  unit: Unit;
  peakKmh: number;
  stale: boolean;
  onToggleUnit: () => void;
}

export function Speedo({ kmh, unit, peakKmh, stale, onToggleUnit }: Props) {
  const max = unit === 'kmh' ? 240 : 150;
  const major = unit === 'kmh' ? 40 : 30;
  const minor = unit === 'kmh' ? 10 : 10;
  const v = toUnit(kmh, unit);
  const pct = Math.min(1, Math.max(0, v / max));
  const angle = START + SWEEP * pct;
  const text = String(Math.round(v)).padStart(3, ' ');
  const w = segWidth('888');
  const scale = 1.05;
  const other = unit === 'kmh' ? `${Math.round(toUnit(kmh, 'mph'))} MPH` : `${Math.round(kmh)} KM/H`;
  const ticks: JSX.Element[] = [];
  for (let t = 0; t <= max; t += minor) {
    const a = START + (SWEEP * t) / max;
    const isMajor = t % major === 0;
    const [x0, y0] = pt(a, R + 12);
    const [x1, y1] = pt(a, R + (isMajor ? 28 : 20));
    const hot = t / max > 0.85;
    ticks.push(<line key={t} x1={x0} y1={y0} x2={x1} y2={y1} stroke={hot ? '#ff3b55' : '#cfe8ff'} strokeOpacity={isMajor ? 0.9 : 0.35} strokeWidth={isMajor ? 3 : 1.5} strokeLinecap="round" />);
    if (isMajor) {
      const [lx, ly] = pt(a, R - 22);
      ticks.push(<text key={'l' + t} x={lx} y={ly} fill="#cfe8ff" fillOpacity={0.7} fontSize={15} fontWeight={700} textAnchor="middle" dominantBaseline="central" className="mono">{t}</text>);
    }
  }
  const [hx, hy] = pt(angle, R);
  return (
    <div className="relative flex h-full w-full items-center justify-center" style={{ opacity: stale ? 0.55 : 1 }}>
      <svg viewBox="0 0 400 400" className="h-full max-h-full w-full max-w-full" style={{ aspectRatio: '1 / 1' }}>
        <defs>
          <linearGradient id="arcgrad" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--cy)" />
            <stop offset="60%" stopColor="var(--a2)" />
            <stop offset="100%" stopColor="var(--a1)" />
          </linearGradient>
        </defs>
        <path d={arc(START, START + SWEEP, R)} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={16} strokeLinecap="round" />
        <path d={arc(START + SWEEP * 0.85, START + SWEEP, R)} fill="none" stroke="rgba(255,40,70,0.35)" strokeWidth={16} strokeLinecap="round" />
        {pct > 0.002 && (
          <path d={arc(START, angle, R)} fill="none" stroke="url(#arcgrad)" strokeWidth={16} strokeLinecap="round" className="glow-soft" />
        )}
        <circle cx={hx} cy={hy} r={9} fill="#fff" className="glow" />
        {ticks}
        <g transform={`translate(${CX - (w * scale) / 2 + 6}, ${CY - 62}) scale(${scale})`} className="glow-soft">
          <SegGroup text={text} color="#f4fbff" />
        </g>
        <text x={CX} y={CY + 58} textAnchor="middle" fill="var(--a2)" fontSize={19} fontWeight={800} letterSpacing={4} className="mono" onClick={onToggleUnit} style={{ cursor: 'pointer' }}>
          {unit === 'kmh' ? 'KM/H' : 'MPH'}
        </text>
        <text x={CX} y={CY + 84} textAnchor="middle" fill="#9fb4c8" fontSize={14} letterSpacing={3} className="mono">{stale ? 'NO GPS' : other}</text>
        <text x={CX} y={CY + 112} textAnchor="middle" fill="#7f93a8" fontSize={12} letterSpacing={3} className="mono">
          PEAK <tspan fill="#e9f4ff" fontWeight={700}>{Math.round(toUnit(peakKmh, unit))}</tspan>
        </text>
        <rect x={CX - 90} y={CY + 28 - 28} width={180} height={150} fill="transparent" onClick={onToggleUnit} />
      </svg>
    </div>
  );
}
