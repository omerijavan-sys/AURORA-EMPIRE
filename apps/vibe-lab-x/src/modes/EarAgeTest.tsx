import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Target, Volume2 } from 'lucide-react';
import type { ModeProps } from '../App';
import { GlassCard, ModeIntro, ResultActions, ScaledFrame, ShareFrame } from '../components/ui';
import { buildLink, setUrl } from '../utils/urlState';

const F_START = 8000;
const F_END = 20000;
const SWEEP_SECONDS = 24; // 500 Hz per second
const RATE = (F_END - F_START) / SWEEP_SECONDS;

const AGE_TABLE: [number, number][] = [
  [20000, 10], [18600, 15], [17000, 20], [16000, 25], [15000, 30], [14000, 38], [12500, 48], [11000, 58], [9500, 68], [8000, 78],
];

function earAge(hz: number): number {
  if (hz >= AGE_TABLE[0][0]) return AGE_TABLE[0][1];
  for (let i = 1; i < AGE_TABLE.length; i++) {
    const [f1, a1] = AGE_TABLE[i];
    const [f0, a0] = AGE_TABLE[i - 1];
    if (hz >= f1) return Math.round(a0 + ((a1 - a0) * (f0 - hz)) / (f0 - f1));
  }
  return AGE_TABLE[AGE_TABLE.length - 1][1];
}

const fmtHz = (hz: number) => hz.toLocaleString('en-US');

type Phase = 'idle' | 'holding' | 'result' | 'tooearly';

function AudioCtor(): typeof AudioContext | undefined {
  const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return w.AudioContext ?? w.webkitAudioContext;
}

function Spectrogram({ cutoff }: { cutoff: number }) {
  const bars = 40;
  const W = 312;
  const H = 150;
  const bw = W / bars;
  const cutIdx = ((cutoff - F_START) / (F_END - F_START)) * bars;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="specg" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="0.6" stopColor="#06b6d4" />
          <stop offset="1" stopColor="#a7f3d0" />
        </linearGradient>
      </defs>
      {Array.from({ length: bars }).map((_, i) => {
        const wave = 0.55 + 0.35 * Math.sin(i * 0.7) * Math.cos(i * 0.23 + 1);
        const heard = i < cutIdx;
        const h = (heard ? wave : 0.1) * (H - 14) * (heard ? 0.5 + (i / bars) * 0.6 : 1);
        return (
          <rect
            key={i}
            x={i * bw + 1}
            y={H - h}
            width={bw - 2}
            height={h}
            rx={2}
            fill={heard ? 'url(#specg)' : 'rgba(255,255,255,0.12)'}
            opacity={heard ? 1 : 0.7}
          />
        );
      })}
      <line x1={cutIdx * bw} x2={cutIdx * bw} y1={0} y2={H} stroke="#f0abfc" strokeWidth={2} strokeDasharray="4 3" />
    </svg>
  );
}

export default function EarAgeTest({ seed }: ModeProps) {
  const tParam = seed?.params.get('target');
  const parsed = tParam ? parseFloat(tParam) : NaN;
  const target = Number.isFinite(parsed) && parsed >= F_START && parsed <= F_END ? Math.round(parsed) : null;

  const [phase, setPhase] = useState<Phase>('idle');
  const [live, setLive] = useState(0);
  const [cutoff, setCutoff] = useState(0);
  const [handle, setHandle] = useState('');
  const ctxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const startRef = useRef(0);
  const rafRef = useRef(0);
  const frameRef = useRef<HTMLDivElement>(null);

  const killAudio = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    const osc = oscRef.current;
    const gain = gainRef.current;
    const ctx = ctxRef.current;
    try {
      if (gain && ctx) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      if (osc) osc.stop(ctx ? ctx.currentTime + 0.05 : 0);
    } catch {
      /* already stopped */
    }
    oscRef.current = null;
    gainRef.current = null;
  }, []);

  useEffect(() => () => {
    killAudio();
    void ctxRef.current?.close();
  }, [killAudio]);

  const finish = useCallback(
    (hz: number) => {
      killAudio();
      const rounded = Math.round(hz / 10) * 10;
      if (rounded < F_START + 500) {
        setPhase('tooearly');
        return;
      }
      setCutoff(Math.min(F_END, rounded));
      setPhase('result');
    },
    [killAudio],
  );

  const press = () => {
    if (phase === 'holding') return;
    const Ctor = AudioCtor();
    if (!Ctor) return;
    if (!ctxRef.current) ctxRef.current = new Ctor();
    const ctx = ctxRef.current;
    void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(F_START, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(F_END, ctx.currentTime + SWEEP_SECONDS);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + 0.05); // gentle level, no click
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    oscRef.current = osc;
    gainRef.current = gain;
    startRef.current = performance.now();
    setPhase('holding');
    setLive(F_START);
    const tick = () => {
      const hz = F_START + ((performance.now() - startRef.current) / 1000) * RATE;
      if (hz >= F_END) {
        finish(F_END);
        return;
      }
      setLive(hz);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const release = () => {
    if (phase !== 'holding') return;
    const hz = F_START + ((performance.now() - startRef.current) / 1000) * RATE;
    finish(Math.min(F_END, hz));
  };

  useEffect(() => {
    if (phase === 'result') setUrl('ear', undefined, { target: String(cutoff) });
  }, [phase, cutoff]);

  const age = earAge(cutoff);
  const link = buildLink('ear', undefined, { target: String(cutoff) });
  const beat = phase === 'result' && target !== null ? cutoff > target : null;

  return (
    <div className="mx-auto max-w-md">
      <ModeIntro emoji="👂" title="EAR AGE & FREQUENCY FLEX" sub="A real tone sweeps from 8,000 to 20,000 Hz. Let go when it vanishes." />
      {target !== null && (
        <div className="mb-4 flex items-center gap-2 rounded-2xl border border-cyan-300/40 bg-cyan-400/10 px-4 py-3 text-sm font-bold text-cyan-200">
          <Target size={18} /> Beat {fmtHz(target)} Hz! Hear it higher.
        </div>
      )}

      {phase !== 'result' && (
        <GlassCard className="text-center">
          {phase === 'tooearly' && (
            <div className="shake mb-3 rounded-xl bg-red-500/20 py-2 text-sm font-bold text-red-200">
              Released too early. Keep holding until it disappears.
            </div>
          )}
          <p className="flex items-center justify-center gap-2 text-[13px] text-white/55">
            <Volume2 size={15} /> Use headphones, volume low. Works offline.
          </p>
          <div className="relative my-8 flex justify-center">
            <button
              onPointerDown={(e) => { e.preventDefault(); press(); }}
              onPointerUp={release}
              onPointerCancel={release}
              onPointerLeave={release}
              onContextMenu={(e) => e.preventDefault()}
              className="noselect spring relative flex h-44 w-44 items-center justify-center rounded-full text-center text-[15px] font-black leading-tight tracking-wide"
              style={{
                touchAction: 'none',
                background: 'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.35), rgba(139,92,246,0.35) 45%, rgba(6,182,212,0.3))',
                border: '1px solid rgba(255,255,255,0.35)',
                boxShadow: phase === 'holding' ? '0 0 70px rgba(6,182,212,0.9), inset 0 0 30px rgba(255,255,255,0.25)' : '0 0 36px rgba(139,92,246,0.55), inset 0 0 24px rgba(255,255,255,0.12)',
                transform: phase === 'holding' ? 'scale(0.96)' : undefined,
                animation: phase === 'holding' ? undefined : 'livepulse 1.8s ease-in-out infinite',
              }}
            >
              HOLD WHILE
              <br />
              YOU HEAR IT
            </button>
          </div>
          <div className="h-8 font-mono text-sm text-white/40">
            {phase === 'holding' ? 'listening…  release when it is gone' : 'Press and hold'}
          </div>
          {phase === 'holding' && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-cyan-400" style={{ width: `${((live - F_START) / (F_END - F_START)) * 100}%` }} /></div>}
        </GlassCard>
      )}

      {phase === 'result' && (
        <>
          {beat !== null && (
            <div className={`mb-3 rounded-2xl border px-4 py-2.5 text-center text-sm font-bold ${beat ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-red-400/40 bg-red-500/15 text-red-200'}`}>
              {beat ? '🏆 You beat the challenge!' : '😤 Not yet. Their ears are still sharper.'}
            </div>
          )}
          <ScaledFrame>
            <ShareFrame ref={frameRef} bg="radial-gradient(circle at 50% 20%, rgba(6,182,212,0.35), transparent 55%), radial-gradient(circle at 10% 100%, rgba(217,70,239,0.3), transparent 55%)">
              <div style={{ padding: '26px 22px', height: '100%', display: 'flex', flexDirection: 'column', textAlign: 'center' }}>
                <div style={{ fontSize: 10, letterSpacing: 4, color: 'rgba(255,255,255,0.5)', fontWeight: 800 }}>EAR AGE • FREQUENCY FLEX</div>
                <div style={{ marginTop: 14, fontSize: 12, letterSpacing: 3, color: '#67e8f9', fontWeight: 800 }}>✓ VERIFIED EAR AGE CARD</div>
                <div style={{ fontFamily: "ui-monospace, Menlo, 'Courier New', monospace", fontSize: 54, fontWeight: 900, marginTop: 10, textShadow: '0 0 30px #06b6d4', lineHeight: 1 }}>
                  {fmtHz(cutoff)}
                  <span style={{ fontSize: 22 }}> Hz</span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 900, letterSpacing: 1.5, marginTop: 12, color: '#f0abfc' }}>
                  EARS OF A {age <= 12 ? 'CHILD ≤' : ''}{age}-YEAR-OLD
                </div>
                <div style={{ marginTop: 16, borderRadius: 18, padding: '12px 10px 8px', background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.15)', boxShadow: '0 0 30px rgba(6,182,212,0.25)' }}>
                  <Spectrogram cutoff={cutoff} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'rgba(255,255,255,0.45)', marginTop: 4 }}>
                    <span>8 kHz</span>
                    <span>cutoff ▏{(cutoff / 1000).toFixed(1)} kHz</span>
                    <span>20 kHz</span>
                  </div>
                </div>
                <div style={{ marginTop: 14, fontSize: 12, color: 'rgba(255,255,255,0.75)', fontWeight: 600 }}>
                  {handle.trim() ? `Holder: ${handle.trim().slice(0, 20)}` : 'Holder: Anonymous legend'}
                </div>
                <div style={{ marginTop: 'auto', fontSize: 13, fontWeight: 800 }}>Hear higher than {fmtHz(cutoff)} Hz? 👂</div>
              </div>
            </ShareFrame>
          </ScaledFrame>
          <div className="mx-auto mt-4 max-w-[360px]">
            <input className="input" placeholder="Name on card (optional)" maxLength={20} value={handle} onChange={(e) => setHandle(e.target.value)} />
            <p className="mt-2 text-center text-[11px] text-white/35">For fun. Results depend on your speaker or headphones.</p>
          </div>
          <ResultActions
            targetRef={frameRef}
            link={link}
            filename={`vibelabx-ear-${cutoff}hz`}
            shareText={`${fmtHz(cutoff)} Hz — ears of a ${age}-year-old. Beat me:`}
          />
          <button onClick={() => setPhase('idle')} className="btn-ghost spring noselect mx-auto mt-2 flex items-center gap-2 text-sm">
            <RotateCcw size={14} /> Test again
          </button>
        </>
      )}
    </div>
  );
}
