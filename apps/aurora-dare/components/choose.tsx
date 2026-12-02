"use client";

import { useEffect, useState } from "react";
import { LEVELS, lockReason } from "@/lib/cards";
import { COLOURS } from "@/lib/game";
import { sounds } from "@/lib/sound";
import type { Kind, Level, Player, Unlocks } from "@/lib/types";
import { confetti } from "./fx";
import { Button } from "./ui";

export function Lock() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function Name({ player, children }: { player: Player; children?: React.ReactNode }) {
  const colour = COLOURS[player.colour % COLOURS.length];
  // As large as fits on one line: a long name shrinks instead of breaking in the middle.
  const longest = Math.max(...player.name.split(/\s+/).map((word) => word.length), 5);
  const size = `min(clamp(2.6rem, 13vw, 4.2rem), calc((min(100vw, 520px) - 40px) / ${(longest * 0.76).toFixed(2)}))`;
  return (
    <div className="text-center">
      <p className="pop break-words font-display uppercase leading-none" style={{ fontSize: size, color: colour, textShadow: `0 0 28px ${colour}66` }} data-testid="who">
        {player.name}
      </p>
      {children}
    </div>
  );
}

interface Props {
  player: Player;
  unlocks: Unlocks;
  level: Level;
  /** False on the phone of someone who is only watching. */
  canAct: boolean;
  onLevel: (level: Level) => void;
  onLocked: (level: Level) => void;
  onPick: (kind: Kind) => void;
  onRefuse: () => void;
}

const HYPE = ["Leo ni leo!", "Hakuna kutoroka.", "The bottle has spoken.", "Kazi kwako, boss.", "Eeh, imekushika!", "No excuses today.", "Wacha tuone.", "Camera iko tayari?"];

export function Choose({ player, unlocks, level, canAct, onLevel, onLocked, onPick, onRefuse }: Props) {
  const [hype] = useState(() => HYPE[Math.floor(Math.random() * HYPE.length)]);
  useEffect(() => {
    sounds.fanfare();
    confetti(110, [COLOURS[player.colour % COLOURS.length], "#FFD700", "#ffffff"]);
  }, [player.id, player.colour]);

  return (
    <div className="flex flex-1 flex-col justify-center gap-6">
      <Name player={player}>
        <p className="mt-2 text-2xl font-bold">{canAct ? "Truth or dare?" : "is choosing..."}</p>
        <p className="mt-1 text-lg font-bold text-gold">{hype}</p>
      </Name>
      {canAct && (
        <>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="How wild">
            {LEVELS.map((item) => {
              const locked = !!lockReason(item.id, unlocks);
              const on = level === item.id && !locked;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  data-testid={`level-${item.id}`}
                  onClick={() => {
                    sounds.tap();
                    if (locked) onLocked(item.id);
                    else onLevel(item.id);
                  }}
                  className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border-2 font-display text-sm uppercase ${on ? "border-gold bg-gold text-night" : "border-line bg-panel text-white"}`}
                >
                  <span className="flex items-center gap-1.5">
                    {locked && <Lock />}
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="-mt-3 text-center text-base font-bold text-mist">{LEVELS.find((l) => l.id === level)?.line}</p>
          <div className="grid grid-cols-2 gap-4">
            <Button tone="violet" className="!min-h-[132px] !rounded-[28px] text-3xl" onClick={() => onPick("truth")} data-testid="truth">
              Truth
            </Button>
            <Button tone="pink" className="!min-h-[132px] !rounded-[28px] text-3xl" onClick={() => onPick("dare")} data-testid="dare">
              Dare
            </Button>
          </div>
          <button type="button" className="quiet self-center" onClick={onRefuse} data-testid="refuse-both">
            I&apos;m not doing either
          </button>
        </>
      )}
    </div>
  );
}
