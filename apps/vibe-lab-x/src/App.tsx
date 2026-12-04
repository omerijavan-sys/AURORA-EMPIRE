import { useState } from 'react';
import type { ComponentType } from 'react';
import { Ear, MessageCircle, Sparkles, UserSearch, Gift } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { readUrl, setUrl } from './utils/urlState';
import type { ModeId, UrlSeed } from './utils/urlState';
import LeakedChat from './modes/LeakedChat';
import ImposterPass from './modes/ImposterPass';
import EarAgeTest from './modes/EarAgeTest';
import SquadWrapped from './modes/SquadWrapped';
import AuraDecoder from './modes/AuraDecoder';

export interface ModeProps {
  seed: UrlSeed | null;
}

const MODES: { id: ModeId; label: string; Icon: LucideIcon; Comp: ComponentType<ModeProps> }[] = [
  { id: 'leaked', label: 'Leaked Chat', Icon: MessageCircle, Comp: LeakedChat },
  { id: 'imposter', label: 'Imposter Pass', Icon: UserSearch, Comp: ImposterPass },
  { id: 'ear', label: 'Ear Age', Icon: Ear, Comp: EarAgeTest },
  { id: 'wrapped', label: 'Squad Wrapped', Icon: Gift, Comp: SquadWrapped },
  { id: 'aura', label: 'Aura Decoder', Icon: Sparkles, Comp: AuraDecoder },
];

export default function App() {
  const [boot] = useState<UrlSeed | null>(() => readUrl());
  const [mode, setMode] = useState<ModeId>(boot?.mode ?? 'leaked');
  const [seed, setSeed] = useState<UrlSeed | null>(boot);

  const switchMode = (m: ModeId) => {
    if (m === mode) return;
    setSeed(null);
    setMode(m);
    setUrl(m);
    window.scrollTo({ top: 0 });
  };

  const active = MODES.find((m) => m.id === mode) ?? MODES[0];
  const Active = active.Comp;

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      {/* ambient neon glow */}
      <div className="pointer-events-none fixed inset-0 -z-0" aria-hidden>
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-violet-600/25 blur-[90px]" />
        <div className="absolute -right-24 top-1/3 h-72 w-72 rounded-full bg-cyan-500/15 blur-[100px]" />
        <div className="absolute -bottom-24 left-1/4 h-72 w-72 rounded-full bg-fuchsia-600/15 blur-[100px]" />
      </div>

      <header
        className="sticky top-0 z-30 border-b border-white/10 bg-[#050508]/70 backdrop-blur-xl"
        style={{ paddingTop: 'env(safe-area-inset-top)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 pt-3">
          <h1
            className="text-lg font-black tracking-[0.22em]"
            style={{
              background: 'linear-gradient(90deg,#c4b5fd,#67e8f9)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              filter: 'drop-shadow(0 0 10px rgba(139,92,246,0.7))',
            }}
          >
            VIBE LAB X
          </h1>
          <span className="rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-white/50">
            offline
          </span>
        </div>
        <nav className="no-scrollbar noselect mx-auto flex max-w-4xl gap-2 overflow-x-auto px-4 pb-3 pt-2.5" aria-label="Modes">
          {MODES.map(({ id, label, Icon }) => {
            const on = id === mode;
            return (
              <button
                key={id}
                onClick={() => switchMode(id)}
                aria-current={on ? 'page' : undefined}
                className={`spring flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold ${
                  on
                    ? 'border-violet-300/60 bg-gradient-to-r from-violet-500/40 to-cyan-500/30 text-white shadow-[0_0_20px_rgba(139,92,246,0.55)]'
                    : 'border-white/12 bg-white/5 text-white/60'
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-4xl px-4 pb-10 pt-5">
        <div key={mode} className="pop-in">
          <Active seed={seed && seed.mode === mode ? seed : null} />
        </div>
      </main>

      <footer className="relative z-10 text-center text-[11px] tracking-wider text-white/30" style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))' }}>
        Powered by PrimegramX
      </footer>
    </div>
  );
}
