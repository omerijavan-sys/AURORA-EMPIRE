import { Coffee, Pause, Play, RotateCcw, Target } from 'lucide-react';
import { Ring } from './Ring';
import { mmss } from '../utils/pomodoro';
import type { PomMode } from '../utils/pomodoro';

interface Props {
  mode: PomMode;
  running: boolean;
  remaining: number;
  total: number;
  focusMinutes: number;
  alert: PomMode | null;
  sessionsToday: number;
  minutesToday: number;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onMode: (m: PomMode) => void;
  onMinutes: (m: number) => void;
  onDismiss: () => void;
}

export function timerColor(mode: PomMode, remaining: number): string {
  if (mode === 'break') return '#35f08a';
  if (remaining <= 60_000) return '#ff3b55';
  if (remaining <= 5 * 60_000) return '#ffb000';
  return '#8b7bff';
}

export function TimerView(p: Props) {
  const color = timerColor(p.mode, p.remaining);
  const pct = p.total ? p.remaining / p.total : 0;
  return (
    <div className="space-y-4">
      {p.alert && (
        <div className="glass fadeup flex items-center gap-3 border-emerald-400/40 p-3.5" onClick={p.onDismiss}>
          <span className="text-2xl">{p.alert === 'focus' ? '🎯' : '☕'}</span>
          <div className="flex-1 text-[13.5px]">
            <b>{p.alert === 'focus' ? 'Focus block complete.' : 'Break over.'}</b>{' '}
            {p.alert === 'focus' ? 'Take a 5-minute break, then rate what you learned.' : 'Ready for the next sprint?'}
          </div>
        </div>
      )}
      <div className="glass flex flex-col items-center px-4 py-6">
        <div className="mb-4 grid w-full max-w-xs grid-cols-2 gap-2">
          <button className="btn" onClick={() => p.onMode('focus')} style={p.mode === 'focus' ? { borderColor: '#8b7bff', background: 'rgba(139,123,255,0.2)' } : undefined}><Target size={15} /> Deep focus</button>
          <button className="btn" onClick={() => p.onMode('break')} style={p.mode === 'break' ? { borderColor: '#35f08a', background: 'rgba(53,240,138,0.15)' } : undefined}><Coffee size={15} /> Break</button>
        </div>
        <Ring pct={pct} size={250} stroke={12} color={color}>
          <span className="font-mono text-[52px] font-extrabold leading-none tracking-tight" style={{ color }}>{mmss(p.remaining)}</span>
          <span className="mt-1.5 text-[10px] font-bold tracking-[0.2em] text-white/45">{p.mode === 'focus' ? (p.running ? 'EXAM MODE · FOCUS' : 'READY TO FOCUS') : 'RECHARGE'}</span>
        </Ring>
        <div className="mt-5 flex items-center gap-3">
          <button className="btn !px-3" onClick={p.onReset} aria-label="Reset timer"><RotateCcw size={17} /></button>
          {p.running ? (
            <button className="btn btn-primary !px-8 !py-3.5 !text-[15px]" onClick={p.onPause}><Pause size={18} /> Pause</button>
          ) : (
            <button className="btn btn-primary !px-8 !py-3.5 !text-[15px]" onClick={p.onStart}><Play size={18} /> Start</button>
          )}
        </div>
        {p.mode === 'focus' && !p.running && (
          <div className="mt-4 flex gap-2">
            {[15, 25, 45].map((m) => (
              <button key={m} className="chip" onClick={() => p.onMinutes(m)} style={p.focusMinutes === m ? { borderColor: '#8b7bff', background: 'rgba(139,123,255,0.2)' } : undefined}>{m} min</button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="glass p-3.5 text-center"><div className="text-[24px] font-extrabold">{p.sessionsToday}</div><div className="text-[10.5px] font-bold tracking-[0.14em] text-white/45">FOCUS BLOCKS TODAY</div></div>
        <div className="glass p-3.5 text-center"><div className="text-[24px] font-extrabold">{p.minutesToday}</div><div className="text-[10.5px] font-bold tracking-[0.14em] text-white/45">MINUTES FOCUSED</div></div>
      </div>
      <p className="px-1 text-[12px] leading-relaxed text-white/40">
        Treat each block like a mini exam: phone on silent, one question at a time, no peeking at hints until you have written your own working. The ring turns amber in the last 5 minutes and red in the last minute.
      </p>
    </div>
  );
}
