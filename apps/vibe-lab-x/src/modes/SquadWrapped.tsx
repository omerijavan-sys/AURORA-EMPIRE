import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject, TouchEvent } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import type { ModeProps } from '../App';
import { GlassCard, ModeIntro, ResultActions, ScaledFrame, SectionTitle, ShareFrame } from '../components/ui';
import { exportCard } from '../utils/nativeShare';
import { buildLink, setUrl } from '../utils/urlState';

interface Archetype {
  tag: string;
  emoji: string;
  line: string;
  stat: string;
}

const ARCHETYPES: Archetype[] = [
  { tag: 'The Chaos Instigator', emoji: '🔥', line: 'Starts the plan, vanishes, then asks "what did I miss".', stat: 'Chaos level' },
  { tag: 'Replies Next Business Day', emoji: '🐢', line: 'Left on read since Tuesday. Reply arrives with a "sorry just seeing this".', stat: 'Reply speed (lower = worse)' },
  { tag: 'Main Character Energy', emoji: '🎬', line: 'Walks into the room like the soundtrack just started.', stat: 'Spotlight' },
  { tag: 'Secret Billionaire', emoji: '💸', line: 'Wears the same hoodie. Owns a very quiet portfolio.', stat: 'Hidden wealth' },
  { tag: 'Unpaid Therapist', emoji: '🛋️', line: 'Everyone vents here. Nobody asks how they are.', stat: 'Emotional labour' },
];

interface Theme {
  name: string;
  a: string;
  b: string;
  glow: string;
}
const THEMES: Theme[] = [
  { name: 'Neon Violet', a: '#a855f7', b: '#ec4899', glow: 'rgba(168,85,247,0.45)' },
  { name: 'Cyber Cyan', a: '#06b6d4', b: '#3b82f6', glow: 'rgba(6,182,212,0.45)' },
  { name: 'Toxic Lime', a: '#a3e635', b: '#10b981', glow: 'rgba(163,230,53,0.4)' },
  { name: 'Sunset Flame', a: '#f97316', b: '#e11d48', glow: 'rgba(249,115,22,0.45)' },
];

interface Friend {
  n: string;
  a: number;
}
interface Deck {
  f: Friend[];
  th: number;
}

function isDeck(v: unknown): v is Deck {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.th === 'number' &&
    THEMES[o.th] !== undefined &&
    Array.isArray(o.f) &&
    o.f.length === 3 &&
    o.f.every((x) => {
      const q = x as Record<string, unknown>;
      return typeof q === 'object' && q !== null && typeof q.n === 'string' && typeof q.a === 'number' && ARCHETYPES[q.a] !== undefined;
    })
  );
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function Slide({ f, i, th }: { f: Friend; i: number; th: Theme }) {
  const ar = ARCHETYPES[f.a];
  const pct = 62 + (hash(f.n + ar.tag) % 38);
  return (
    <ShareFrame
      bg={`radial-gradient(circle at 50% 18%, ${th.glow}, transparent 58%), linear-gradient(160deg, ${th.a}33, transparent 45%), radial-gradient(circle at 90% 100%, ${th.b}44, transparent 55%)`}
    >
      <div style={{ padding: '28px 24px', height: '100%', display: 'flex', flexDirection: 'column', textAlign: 'center' }}>
        <div style={{ display: 'flex', gap: 5 }}>
          {[0, 1, 2].map((k) => (
            <div key={k} style={{ flex: 1, height: 3, borderRadius: 2, background: k <= i ? '#fff' : 'rgba(255,255,255,0.25)' }} />
          ))}
        </div>
        <div style={{ marginTop: 16, fontSize: 11, letterSpacing: 5, fontWeight: 800, color: 'rgba(255,255,255,0.6)' }}>SQUAD WRAPPED</div>
        <div style={{ fontSize: 12, marginTop: 4, color: 'rgba(255,255,255,0.5)' }}>card {i + 1} of 3</div>
        <div className="pop-in" style={{ fontSize: 84, marginTop: 30 }}>{ar.emoji}</div>
        <div style={{ marginTop: 16, fontSize: 12, letterSpacing: 3, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>YOU ARE</div>
        <div
          className="pop-in"
          style={{
            fontSize: f.n.length > 9 ? 36 : 46,
            fontWeight: 900,
            lineHeight: 1.05,
            marginTop: 4,
            background: `linear-gradient(90deg, ${th.a}, ${th.b})`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            wordBreak: 'break-word',
          }}
        >
          {f.n.toUpperCase()}
        </div>
        <div
          style={{
            margin: '18px auto 0',
            padding: '10px 16px',
            borderRadius: 999,
            border: `1.5px solid ${th.a}`,
            background: 'rgba(0,0,0,0.35)',
            fontWeight: 900,
            fontSize: 16,
            boxShadow: `0 0 24px ${th.glow}`,
          }}
        >
          {ar.tag}
        </div>
        <div style={{ marginTop: 18, fontSize: 14, lineHeight: 1.4, color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>{ar.line}</div>
        <div style={{ marginTop: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, letterSpacing: 2, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>
            <span>{ar.stat.toUpperCase()}</span>
            <span>{pct}%</span>
          </div>
          <div style={{ marginTop: 5, height: 8, borderRadius: 6, background: 'rgba(255,255,255,0.14)' }}>
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 6, background: `linear-gradient(90deg, ${th.a}, ${th.b})`, boxShadow: `0 0 14px ${th.a}` }} />
          </div>
        </div>
      </div>
    </ShareFrame>
  );
}

export default function SquadWrapped({ seed }: ModeProps) {
  const seeded = seed && isDeck(seed.d) ? seed.d : null;
  const [friends, setFriends] = useState<Friend[]>(seeded?.f ?? [{ n: '', a: 0 }, { n: '', a: 2 }, { n: '', a: 4 }]);
  const [th, setTh] = useState<number>(seeded?.th ?? 0);
  const [built, setBuilt] = useState<boolean>(seeded !== null);
  const [idx, setIdx] = useState(0);
  const [auto, setAuto] = useState<boolean>(seeded !== null); // linked decks play themselves
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const frameRef = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);

  const names = friends.map((f, i) => ({ ...f, n: f.n.trim() || `Friend ${i + 1}` }));
  const deck: Deck = { f: names, th };
  const link = buildLink('wrapped', deck);

  useEffect(() => {
    if (!built || !auto) return;
    const t = window.setTimeout(() => setIdx((i) => (i + 1) % 3), 3800);
    return () => window.clearTimeout(t);
  }, [built, auto, idx]);

  const setF = (i: number, p: Partial<Friend>) => setFriends((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));

  const onTouchStart = (e: TouchEvent) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) < 40) return;
    setAuto(false);
    setIdx((i) => (dx < 0 ? Math.min(2, i + 1) : Math.max(0, i - 1)));
  };

  const exportAll = async () => {
    if (busy) return;
    setBusy(true);
    setAuto(false);
    try {
      for (let i = 0; i < 3; i++) {
        setIdx(i);
        await wait(250);
        if (frameRef.current) await exportCard(frameRef.current, `vibelabx-wrapped-${i + 1}-${names[i].n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, `Squad Wrapped ${i + 1}/3`);
        await wait(300);
      }
      setNote('All 3 cards exported ✓');
    } catch {
      setNote('Export failed — try again');
    } finally {
      setBusy(false);
      window.setTimeout(() => setNote(''), 2600);
    }
  };

  if (!built) {
    return (
      <div className="mx-auto max-w-md">
        <ModeIntro emoji="🎁" title="SQUAD WRAPPED" sub="3 friends, 3 archetypes, 1 story deck." />
        {friends.map((f, i) => (
          <GlassCard key={i} className="mb-3">
            <SectionTitle>Friend {i + 1}</SectionTitle>
            <input className="input mb-3" maxLength={16} placeholder="Name" value={f.n} onChange={(e) => setF(i, { n: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              {ARCHETYPES.map((a, ai) => (
                <button key={a.tag} onClick={() => setF(i, { a: ai })} className={`spring noselect rounded-full border px-3 py-1.5 text-[13px] ${f.a === ai ? 'border-violet-400/70 bg-violet-500/25 shadow-[0_0_16px_rgba(139,92,246,0.4)]' : 'border-white/12 bg-white/5 text-white/70'}`}>
                  {a.emoji} {a.tag}
                </button>
              ))}
            </div>
          </GlassCard>
        ))}
        <GlassCard className="mb-3">
          <SectionTitle>Neon theme</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((t, i) => (
              <button key={t.name} onClick={() => setTh(i)} className={`spring noselect flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${th === i ? 'border-white/50 bg-white/10' : 'border-white/12 bg-white/5 text-white/70'}`}>
                <span className="h-4 w-8 rounded-full" style={{ background: `linear-gradient(90deg, ${t.a}, ${t.b})` }} />
                {t.name}
              </button>
            ))}
          </div>
        </GlassCard>
        <button
          onClick={() => { setBuilt(true); setIdx(0); setAuto(false); setUrl('wrapped', deck); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          className="btn-primary spring noselect w-full"
        >
          GENERATE MY DECK 🎁
        </button>
      </div>
    );
  }

  const theme = THEMES[th];
  return (
    <div className="mx-auto max-w-md">
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-2xl border border-white/12 bg-white/5 p-1">
        {names.map((f, i) => (
          <button key={i} onClick={() => { setAuto(false); setIdx(i); }} className={`spring noselect truncate rounded-xl py-2 text-xs font-bold ${idx === i ? 'bg-white text-black' : 'text-white/60'}`}>
            {i + 1}. {f.n}
          </button>
        ))}
      </div>
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} key={idx} className="pop-in">
        <ScaledFrame>
          <FrameHolder frameRef={frameRef}>
            <Slide f={names[idx]} i={idx} th={theme} />
          </FrameHolder>
        </ScaledFrame>
      </div>
      <p className="mt-2 text-center text-[11px] text-white/35">Swipe the card or tap a tab. {auto ? 'Auto-playing…' : ''}</p>
      <ResultActions
        targetRef={frameRef}
        link={link}
        filename={`vibelabx-wrapped-${idx + 1}`}
        shareText="You made my Squad Wrapped 👀 watch the deck:"
      />
      <div className="mx-auto mt-1 grid max-w-[360px] grid-cols-2 gap-2.5">
        <button onClick={exportAll} disabled={busy} className="btn-ghost spring noselect flex items-center justify-center gap-1.5 text-sm">
          <Download size={14} /> {busy ? 'Exporting…' : 'Export all 3'}
        </button>
        <button onClick={() => { setBuilt(false); setUrl('wrapped'); }} className="btn-ghost spring noselect flex items-center justify-center gap-1.5 text-sm">
          <RotateCcw size={14} /> Edit deck
        </button>
      </div>
      <div className="mt-2 h-5 text-center text-xs text-cyan-300">{note}</div>
    </div>
  );
}

/** Gives the Slide's ShareFrame a ref the export code can capture. */
function FrameHolder({ children, frameRef }: { children: ReactNode; frameRef: RefObject<HTMLDivElement> }) {
  return (
    <div
      ref={(el) => {
        // the capture node is the 360x640 frame inside this wrapper
        (frameRef as { current: HTMLDivElement | null }).current = (el?.firstElementChild as HTMLDivElement | null) ?? null;
      }}
      style={{ width: 360, height: 640 }}
    >
      {children}
    </div>
  );
}
