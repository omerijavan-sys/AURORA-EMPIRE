import { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { ModeProps } from '../App';
import { ModeIntro, ResultActions, ScaledFrame, SectionTitle, ShareFrame } from '../components/ui';
import { buildLink, setUrl } from '../utils/urlState';

const STEPS: { key: string; title: string; opts: { label: string; emoji: string }[] }[] = [
  {
    key: 'ride',
    title: 'Dream Ride',
    opts: [
      { label: 'Shelby GT500KR', emoji: '🐍' },
      { label: 'BMW M3 Competition', emoji: '🏁' },
      { label: 'Lamborghini Huracán', emoji: '🐂' },
      { label: 'Matte Black G-Wagon', emoji: '🖤' },
    ],
  },
  {
    key: 'fuel',
    title: 'Fuel',
    opts: [
      { label: 'Red Bull', emoji: '⚡' },
      { label: 'Iced Latte', emoji: '🧊' },
      { label: 'Water Only', emoji: '💧' },
      { label: 'Late Night Snacks', emoji: '🍟' },
    ],
  },
  {
    key: 'habit',
    title: '2 AM Habit',
    opts: [
      { label: 'Building Apps', emoji: '💻' },
      { label: 'Overthinking', emoji: '🌀' },
      { label: 'Gaming', emoji: '🎮' },
      { label: 'Listening to Music', emoji: '🎧' },
    ],
  },
  {
    key: 'social',
    title: 'Social Mode',
    opts: [
      { label: 'Ghost Mode', emoji: '👻' },
      { label: 'Group Chat Menace', emoji: '📣' },
      { label: 'Silent Observer', emoji: '👁️' },
    ],
  },
];

// Rules engine: ride x social => title (4 x 3 = 12 unique auras)
const ADJ = ['Venomous', 'Precision', 'Raging', 'Shadow'];
const NOUN = ['Phantom', 'Menace', 'Oracle'];

// Score contributions: base 40 + ride + fuel + habit + social, clamped to 41-99
const RIDE_PTS = [14, 11, 18, 12];
const FUEL_PTS = [12, 8, 5, 10];
const HABIT_PTS = [15, 9, 8, 6];
const SOCIAL_PTS = [6, 18, 11];

const HABIT_LINE = [
  'You build at 2 AM while everyone else sleeps, then act surprised when it works.',
  'You rehearse conversations that will never happen, and win every one of them.',
  'You call it "one more match" and it is somehow sunrise.',
  'Your playlist knows you better than your friends do, and has fewer opinions.',
];
const FUEL_LINE = [
  'Running on energy drinks and pure audacity.',
  'Powered by iced coffee and a suspicious amount of confidence.',
  'Hydrated and dangerous. Nobody trusts the calm one.',
  'Snack-fuelled and unstoppable, mostly after midnight.',
];
const SOCIAL_TAIL = [
  'Unreachable by design.',
  'The group chat survives only because of you.',
  'You see everything and say nothing.',
];

const TIER = (s: number) => (s >= 90 ? 'LEGENDARY' : s >= 78 ? 'EPIC' : s >= 64 ? 'RARE' : 'COLLECTOR');

function isPicks(v: unknown): v is { p: number[] } {
  if (typeof v !== 'object' || v === null) return false;
  const p = (v as { p?: unknown }).p;
  return Array.isArray(p) && p.length === 4 && p.every((x, i) => Number.isInteger(x) && x >= 0 && x < STEPS[i].opts.length);
}

function decode(picks: number[]) {
  const [ride, fuel, habit, social] = picks;
  const score = Math.max(41, Math.min(99, 40 + RIDE_PTS[ride] + FUEL_PTS[fuel] + HABIT_PTS[habit] + SOCIAL_PTS[social]));
  return {
    title: `The ${ADJ[ride]} ${NOUN[social]}`,
    score,
    tier: TIER(score),
    line1: HABIT_LINE[habit],
    line2: `${FUEL_LINE[fuel]} ${SOCIAL_TAIL[social]}`,
    chips: picks.map((p, i) => STEPS[i].opts[p]),
  };
}

export default function AuraDecoder({ seed }: ModeProps) {
  const seeded = seed && isPicks(seed.d) ? seed.d.p : null;
  const [picks, setPicks] = useState<number[]>(seeded ?? []);
  const frameRef = useRef<HTMLDivElement>(null);
  const step = picks.length;

  if (step < 4) {
    const s = STEPS[step];
    return (
      <div className="mx-auto max-w-md">
        <ModeIntro emoji="🔮" title="AURA & TASTE DECODER" sub="4 lightning picks. No overthinking. (You will overthink.)" />
        <div className="mb-4 flex gap-1.5">
          {STEPS.map((_, i) => (
            <div key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= step ? 'linear-gradient(90deg,#8b5cf6,#06b6d4)' : 'rgba(255,255,255,0.12)' }} />
          ))}
        </div>
        <SectionTitle hint={`${step + 1}/4`}>{s.title}</SectionTitle>
        <div className="grid gap-2.5">
          {s.opts.map((o, i) => (
            <button
              key={o.label}
              onClick={() => {
                const next = [...picks, i];
                setPicks(next);
                if (next.length === 4) setUrl('aura', { p: next });
              }}
              className="glass spring noselect flex items-center gap-3 p-4 text-left text-base font-bold"
              style={{ borderRadius: 18 }}
            >
              <span className="text-2xl">{o.emoji}</span>
              {o.label}
            </button>
          ))}
        </div>
        {step > 0 && (
          <button onClick={() => setPicks(picks.slice(0, -1))} className="mx-auto mt-4 block text-xs text-white/40 underline">
            Back
          </button>
        )}
      </div>
    );
  }

  const r = decode(picks);
  const link = buildLink('aura', { p: picks });
  const hue = (picks[0] * 70 + picks[3] * 40) % 360;

  return (
    <div className="mx-auto max-w-md">
      <ScaledFrame>
        <ShareFrame
          ref={frameRef}
          bg={`radial-gradient(circle at 50% 12%, hsla(${hue},90%,60%,0.35), transparent 55%), radial-gradient(circle at 10% 100%, hsla(${(hue + 120) % 360},90%,60%,0.3), transparent 55%)`}
        >
          <div style={{ padding: '22px 20px', height: '100%' }}>
            {/* holographic collector card */}
            <div
              style={{
                height: '100%',
                borderRadius: 26,
                padding: 3,
                backgroundImage: `linear-gradient(135deg, hsl(${hue},95%,65%), hsl(${(hue + 70) % 360},95%,65%), hsl(${(hue + 160) % 360},95%,65%), hsl(${(hue + 250) % 360},95%,65%))`,
                boxShadow: `0 0 40px hsla(${hue},95%,60%,0.45)`,
              }}
            >
              <div
                style={{
                  height: '100%',
                  borderRadius: 24,
                  background: 'linear-gradient(160deg, #0d0d18, #08080f 60%)',
                  backgroundImage: `linear-gradient(115deg, transparent 20%, hsla(${hue},95%,70%,0.12) 38%, hsla(${(hue + 90) % 360},95%,70%,0.14) 50%, transparent 68%), linear-gradient(160deg, #0d0d18, #08080f 60%)`,
                  padding: '18px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  textAlign: 'center',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, letterSpacing: 3, fontWeight: 800, color: 'rgba(255,255,255,0.55)' }}>
                  <span>AURA CARD</span>
                  <span style={{ color: `hsl(${hue},95%,72%)` }}>{r.tier}</span>
                </div>
                <div style={{ fontSize: 64, marginTop: 14 }}>{r.chips[0].emoji}</div>
                <div style={{ fontSize: 11, letterSpacing: 4, marginTop: 8, color: 'rgba(255,255,255,0.55)', fontWeight: 700 }}>YOUR AURA TITLE</div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 900,
                    lineHeight: 1.1,
                    marginTop: 4,
                    backgroundImage: `linear-gradient(90deg, hsl(${hue},95%,70%), hsl(${(hue + 120) % 360},95%,70%))`,
                    WebkitBackgroundClip: 'text',
                    backgroundClip: 'text',
                    color: 'transparent',
                  }}
                >
                  {r.title}
                </div>
                <div style={{ marginTop: 14, padding: '10px', borderRadius: 16, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)' }}>
                  <div style={{ fontSize: 9, letterSpacing: 3, color: 'rgba(255,255,255,0.5)' }}>MENACE / MAIN CHARACTER SCORE</div>
                  <div style={{ fontSize: 48, fontWeight: 900, lineHeight: 1.1, color: `hsl(${hue},95%,72%)`, textShadow: `0 0 24px hsl(${hue},95%,60%)` }}>{r.score}%</div>
                </div>
                <div style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.4, color: 'rgba(255,255,255,0.88)', fontWeight: 600 }}>
                  {r.line1}
                  <br />
                  <span style={{ color: 'rgba(255,255,255,0.7)', fontWeight: 500 }}>{r.line2}</span>
                </div>
                <div style={{ marginTop: 'auto', display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'center' }}>
                  {r.chips.map((c) => (
                    <span key={c.label} style={{ fontSize: 10, padding: '4px 8px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.07)' }}>
                      {c.emoji} {c.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </ShareFrame>
      </ScaledFrame>
      <ResultActions targetRef={frameRef} link={link} filename={`vibelabx-aura-${r.score}`} shareText={`${r.title} — ${r.score}%. Decode your aura:`} />
      <button onClick={() => { setPicks([]); setUrl('aura'); }} className="btn-ghost spring noselect mx-auto mt-2 flex items-center gap-2 text-sm">
        <RotateCcw size={14} /> Decode again
      </button>
    </div>
  );
}
