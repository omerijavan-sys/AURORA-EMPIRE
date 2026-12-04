import { useEffect, useRef, useState } from 'react';
import { Eye, Pause, Play, Plus, RotateCcw, X } from 'lucide-react';
import type { ModeProps } from '../App';
import { GlassCard, ModeIntro, ResultActions, ScaledFrame, SectionTitle, ShareFrame } from '../components/ui';
import { buildLink } from '../utils/urlState';

const MIN_P = 3;
const MAX_P = 10;

const CATEGORIES: Record<string, string[]> = {
  'Supercars & Luxury': ['Lamborghini', 'Ferrari', 'Rolls-Royce', 'Bugatti', 'Porsche 911', 'Rolex', 'Private jet', 'Yacht', 'G-Wagon', 'Shelby GT500', 'McLaren', 'Penthouse'],
  'Nairobi & Campus Life': ['Matatu', 'Nyama choma', 'Westlands', 'Uni cafeteria', 'Mpesa', 'Boda boda', 'Sheng', 'Kenyatta Avenue', 'All-nighter', 'Hostel', 'Githeri', 'Thika Road'],
  'Movies & Pop Culture': ['Titanic', 'Batman', 'Squid Game', 'Netflix', 'Oscars', 'TikTok dance', 'Spotify Wrapped', 'Marvel', 'Harry Potter', 'Karaoke', 'Reality TV', 'Beyoncé'],
  'Food & Drinks': ['Pizza', 'Chapati', 'Ugali', 'Bubble tea', 'Burger', 'Samosa', 'Iced latte', 'Sushi', 'Pilau', 'Ice cream', 'Energy drink', 'Mandazi'],
  'Random Mix': ['Umbrella', 'Passport', 'Volcano', 'Selfie', 'Alarm clock', 'Wi-Fi', 'Parachute', 'Treasure map', 'Charger', 'Moon', 'Skateboard', 'Gym'],
};
const CAT_NAMES = Object.keys(CATEGORIES);

type Phase = 'setup' | 'pass' | 'discuss' | 'reveal';

interface Round {
  word: string;
  imposter: number;
  cat: string;
}

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export default function ImposterPass({ seed }: ModeProps) {
  void seed;
  const [players, setPlayers] = useState<string[]>(['Player 1', 'Player 2', 'Player 3']);
  const [cat, setCat] = useState(CAT_NAMES[0]);
  const [phase, setPhase] = useState<Phase>('setup');
  const [round, setRound] = useState<Round | null>(null);
  const [turn, setTurn] = useState(0);
  const [holding, setHolding] = useState(false);
  const [seen, setSeen] = useState(false);
  const [secs, setSecs] = useState(180);
  const [running, setRunning] = useState(false);
  const [unmasked, setUnmasked] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      setSecs((s) => {
        if (s <= 1) {
          setRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [running]);

  const setName = (i: number, v: string) => setPlayers((p) => p.map((x, j) => (j === i ? v : x)));
  const clean = players.map((p, i) => p.trim() || `Player ${i + 1}`);

  const start = () => {
    const words = CATEGORIES[cat];
    setRound({ word: pick(words), imposter: Math.floor(Math.random() * players.length), cat });
    setTurn(0);
    setSeen(false);
    setHolding(false);
    setSecs(180);
    setRunning(false);
    setUnmasked(false);
    setPhase('pass');
  };

  const nextPlayer = () => {
    if (turn + 1 >= players.length) {
      setPhase('discuss');
      setRunning(true);
      return;
    }
    setTurn(turn + 1);
    setSeen(false);
    setHolding(false);
  };

  const mmss = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  // ---------- setup
  if (phase === 'setup') {
    return (
      <div className="mx-auto max-w-md">
        <ModeIntro emoji="🕵️" title="IMPOSTER PASS" sub="Pass one phone around. One of you has no idea what the word is." />
        <GlassCard className="mb-3">
          <SectionTitle hint={`${players.length}/${MAX_P} (min ${MIN_P})`}>Players</SectionTitle>
          <div className="grid gap-2">
            {players.map((p, i) => (
              <div key={i} className="flex gap-2">
                <input className="input" maxLength={14} value={p} onChange={(e) => setName(i, e.target.value)} />
                {players.length > MIN_P && (
                  <button aria-label="Remove player" onClick={() => setPlayers((ps) => ps.filter((_, j) => j !== i))} className="btn-ghost spring noselect px-3">
                    <X size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button
            onClick={() => setPlayers((p) => [...p, `Player ${p.length + 1}`])}
            disabled={players.length >= MAX_P}
            className={`btn-ghost spring noselect mt-3 flex w-full items-center justify-center gap-2 text-sm ${players.length >= MAX_P ? 'opacity-40' : ''}`}
          >
            <Plus size={16} /> Add player
          </button>
        </GlassCard>
        <GlassCard className="mb-3">
          <SectionTitle>Category</SectionTitle>
          <div className="grid gap-2">
            {CAT_NAMES.map((c) => (
              <button key={c} onClick={() => setCat(c)} className={`spring noselect rounded-xl border px-3 py-2.5 text-left text-sm font-semibold ${cat === c ? 'border-violet-400/70 bg-violet-500/25 shadow-[0_0_16px_rgba(139,92,246,0.4)]' : 'border-white/12 bg-white/5 text-white/70'}`}>
                {c}
              </button>
            ))}
          </div>
        </GlassCard>
        <button onClick={start} className="btn-primary spring noselect w-full">START ROUND</button>
      </div>
    );
  }

  const r = round as Round;

  // ---------- pass the phone
  if (phase === 'pass') {
    const isImp = turn === r.imposter;
    return (
      <div className="mx-auto max-w-md text-center">
        <div className="mb-3 text-xs font-semibold tracking-widest text-white/40">PLAYER {turn + 1} OF {players.length}</div>
        <div
          onPointerDown={() => { setHolding(true); setSeen(true); }}
          onPointerUp={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
          onPointerCancel={() => setHolding(false)}
          onContextMenu={(e) => e.preventDefault()}
          role="button"
          aria-label="Hold to reveal"
          className="noselect glass flex h-80 w-full flex-col items-center justify-center px-6"
          style={{
            touchAction: 'none',
            borderColor: holding ? (isImp ? 'rgba(239,68,68,0.7)' : 'rgba(6,182,212,0.7)') : undefined,
            boxShadow: holding ? (isImp ? '0 0 60px rgba(239,68,68,0.5)' : '0 0 60px rgba(6,182,212,0.4)') : undefined,
          }}
        >
          {holding ? (
            isImp ? (
              <>
                <div className="text-sm font-bold tracking-widest text-red-300">SECRET ROLE</div>
                <div className="mt-3 text-3xl font-black leading-tight text-red-400" style={{ textShadow: '0 0 28px rgba(239,68,68,0.9)' }}>
                  YOU ARE THE IMPOSTER
                </div>
                <div className="mt-2 text-lg font-bold text-red-200">BLEND IN</div>
                <div className="mt-4 text-xs text-white/50">Category: {r.cat}</div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold tracking-widest text-cyan-300">THE SECRET WORD</div>
                <div className="mt-3 text-4xl font-black text-white" style={{ textShadow: '0 0 28px rgba(6,182,212,0.8)' }}>{r.word}</div>
                <div className="mt-4 text-xs text-white/50">Category: {r.cat}</div>
              </>
            )
          ) : (
            <>
              <Eye size={34} className="text-white/40" />
              <div className="mt-3 text-sm text-white/50">Pass phone to</div>
              <div className="mt-1 text-3xl font-black">{clean[turn]}</div>
              <div className="mt-4 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold tracking-widest text-white/70">TAP &amp; HOLD TO REVEAL</div>
            </>
          )}
        </div>
        <button
          onClick={nextPlayer}
          disabled={!seen || holding}
          className={`btn-primary spring noselect mt-4 w-full ${!seen || holding ? 'opacity-30' : ''}`}
        >
          {turn + 1 >= players.length ? 'Everyone has seen it → Discuss' : 'Hide & pass to next player'}
        </button>
      </div>
    );
  }

  // ---------- discussion timer
  if (phase === 'discuss') {
    return (
      <div className="mx-auto max-w-md text-center">
        <ModeIntro emoji="🗣️" title="DISCUSS" sub="Describe the word without saying it. Find the imposter." />
        <GlassCard className="noselect">
          <div className="font-mono text-7xl font-black tabular-nums" style={{ color: secs <= 20 ? '#f87171' : '#67e8f9', textShadow: '0 0 30px currentColor' }}>
            {mmss}
          </div>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={() => setRunning((x) => !x)} className="btn-ghost spring flex items-center gap-2 text-sm">
              {running ? <Pause size={16} /> : <Play size={16} />}
              {running ? 'Pause' : 'Resume'}
            </button>
            <button onClick={() => setSecs((s) => s + 30)} className="btn-ghost spring text-sm">+30s</button>
          </div>
          {secs === 0 && <p className="mt-3 text-sm font-bold text-red-300">Time is up. Vote now!</p>}
        </GlassCard>
        <button onClick={() => { setRunning(false); setPhase('reveal'); }} className="btn-primary spring noselect mt-4 w-full">
          UNMASK IMPOSTER
        </button>
      </div>
    );
  }

  // ---------- reveal
  const imposterName = clean[r.imposter];
  return (
    <div className="mx-auto max-w-md">
      {!unmasked ? (
        <div className="text-center">
          <ModeIntro emoji="🎭" title="THE MOMENT OF TRUTH" sub="Everyone point at who you think it is. Then tap." />
          <button onClick={() => setUnmasked(true)} className="btn-primary spring noselect w-full py-6 text-xl">REVEAL</button>
        </div>
      ) : (
        <>
          <ScaledFrame>
            <ShareFrame ref={frameRef} bg="radial-gradient(circle at 50% 30%, rgba(239,68,68,0.38), transparent 58%), radial-gradient(circle at 90% 100%, rgba(139,92,246,0.3), transparent 50%)">
              <div style={{ padding: '30px 24px', height: '100%', display: 'flex', flexDirection: 'column', textAlign: 'center' }}>
                <div style={{ fontSize: 11, letterSpacing: 5, color: 'rgba(255,255,255,0.55)', fontWeight: 800 }}>IMPOSTER PASS</div>
                <div style={{ fontSize: 60, marginTop: 24 }}>🎭</div>
                <div style={{ fontSize: 13, letterSpacing: 4, fontWeight: 800, color: '#fca5a5', marginTop: 10 }}>THE IMPOSTER WAS</div>
                <div
                  className="pop-in"
                  style={{ fontSize: imposterName.length > 9 ? 40 : 54, fontWeight: 900, color: '#f87171', textShadow: '0 0 36px rgba(239,68,68,0.9)', marginTop: 8, lineHeight: 1.05, wordBreak: 'break-word' }}
                >
                  {imposterName.toUpperCase()}
                </div>
                <div style={{ marginTop: 26, padding: '14px', borderRadius: 18, background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.15)' }}>
                  <div style={{ fontSize: 10, letterSpacing: 3, color: 'rgba(255,255,255,0.5)' }}>THE SECRET WORD</div>
                  <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }}>{r.word}</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginTop: 4 }}>{r.cat}</div>
                </div>
                <div style={{ marginTop: 'auto', fontSize: 12, color: 'rgba(255,255,255,0.65)', fontWeight: 600 }}>
                  {players.length} players • did you guess right? 👀
                </div>
              </div>
            </ShareFrame>
          </ScaledFrame>
          <ResultActions
            targetRef={frameRef}
            link={buildLink('imposter')}
            filename="vibelabx-imposter-unmasked"
            shareText={`${imposterName} was the imposter. Play Imposter Pass:`}
          />
          <button onClick={() => setPhase('setup')} className="btn-ghost spring noselect mx-auto mt-2 flex items-center gap-2 text-sm">
            <RotateCcw size={14} /> New round
          </button>
        </>
      )}
    </div>
  );
}
