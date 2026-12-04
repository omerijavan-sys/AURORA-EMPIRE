import { TARGETS } from '../utils/sprint';
import type { Phase, Splits, Target } from '../utils/sprint';
import type { PBs } from '../utils/storage';
import { SegSvg } from './SevenSeg';

const PHASE: Record<Phase, { label: string; color: string; pulse?: boolean }> = {
  idle: { label: 'STOP TO ARM', color: '#7f93a8' },
  armed: { label: 'ARMED · GO', color: '#35f08a', pulse: true },
  running: { label: 'RUNNING', color: 'var(--a1)' },
  done: { label: 'COMPLETE', color: 'var(--cy)' },
};

interface Props {
  phase: Phase;
  timerMs: number;
  splits: Splits;
  pbs: PBs;
  hits: Set<Target>;
  onResetPBs: () => void;
}

export function SprintPanel({ phase, timerMs, splits, pbs, hits, onResetPBs }: Props) {
  const p = PHASE[phase];
  const secs = Math.min(99.999, timerMs / 1000);
  const text = secs.toFixed(3).padStart(6, ' ');
  return (
    <div className="glass flex h-full min-h-0 w-full flex-col p-3">
      <div className="flex items-center justify-between">
        <span className="mono text-[10px] font-bold tracking-[0.2em] text-white/50">SPRINT</span>
        <span className={`chip mono ${p.pulse ? 'pulse' : ''}`} style={{ color: p.color, borderColor: p.color }}>{p.label}</span>
      </div>
      <div className="mx-auto my-1.5 w-full max-w-[220px] glow-soft">
        <SegSvg text={text} color={phase === 'running' ? '#fff' : 'var(--a2)'} className="h-auto w-full" />
      </div>
      <div className="mono mt-auto space-y-1.5">
        {TARGETS.map((t) => {
          const s = splits[t];
          const pb = pbs[String(t) as '30' | '60' | '100'];
          const hit = hits.has(t);
          return (
            <div key={t} className="flex items-center justify-between gap-1 whitespace-nowrap rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
              <span className="text-[10px] tracking-wider text-white/60">0–{t}</span>
              <span className={`text-[14px] font-bold ${s !== undefined ? 'text-white' : 'text-white/25'}`}>{s !== undefined ? s.toFixed(2) + 's' : '--.--'}</span>
              <span className="min-w-[52px] text-right text-[9px] tracking-wide" style={{ color: hit ? '#35f08a' : 'rgba(255,255,255,0.4)' }}>
                {hit ? 'NEW PB' : pb !== undefined ? 'PB ' + pb.toFixed(2) : 'PB --'}
              </span>
            </div>
          );
        })}
      </div>
      <button className="mono mt-2 self-end text-[9.5px] tracking-widest text-white/35 underline-offset-2 active:text-white/70" onClick={onResetPBs}>RESET BESTS</button>
    </div>
  );
}
