"use client";

import { useEffect } from "react";
import { PUNISHMENTS } from "@/lib/content/punishments";
import { sounds } from "@/lib/sound";
import { badgesFor } from "@/lib/stats";
import type { Outcome, Player, Tally } from "@/lib/types";
import { Name } from "./choose";
import { confetti, shake } from "./fx";
import { Button } from "./ui";

const HEAD: Record<Outcome, [string, string]> = {
  passed: ["Passed!", "#00C853"],
  failed: ["Forfeit paid", "#FFD700"],
  refused: ["Chicken tax paid", "#FFD700"],
  skipped: ["Skipped", "#C9BCDA"],
};

export function Badges({ tally }: { tally: Tally }) {
  const earned = badgesFor(tally);
  if (!earned.length) return null;
  return (
    <ul className="flex flex-wrap justify-center gap-2" aria-label="Badges">
      {earned.map((badge) => (
        <li key={badge.id} className="rounded-full px-3 py-1 font-display text-xs text-night" style={{ background: badge.colour === "#7C3AED" ? "#C4A5FF" : badge.colour }} title={badge.how}>
          {badge.name}
        </li>
      ))}
    </ul>
  );
}

interface Props {
  player: Player;
  outcome: Outcome;
  points: number;
  punishment: number | null;
  tally: Tally;
  /** False on the phone of someone who is only watching. */
  canNext: boolean;
  onNext: () => void;
  onScores?: () => void;
}

export function Result({ player, outcome, points, punishment, tally, canNext, onNext, onScores }: Props) {
  useEffect(() => {
    if (outcome === "passed") {
      sounds.fanfare();
      sounds.cheer();
      confetti(220);
      shake();
    } else sounds.tap();
  }, [outcome]);
  const [title, colour] = HEAD[outcome];
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="my-auto flex flex-col gap-5 text-center" data-testid="result">
        <Name player={player} />
        <p className="pop font-display text-5xl uppercase leading-tight" style={{ color: colour }}>
          {title}
        </p>
        {outcome === "passed" && (
          <p className="font-display text-3xl">
            +{points} point{points === 1 ? "" : "s"}
          </p>
        )}
        {punishment !== null && <p className="px-4 text-lg font-bold text-mist">{PUNISHMENTS[punishment].full}</p>}
        {outcome === "skipped" && <p className="px-4 text-lg font-bold text-mist">Too much is too much. No forfeit.</p>}
        <p className="text-base font-bold text-mist">
          Total {tally.points} point{tally.points === 1 ? "" : "s"}
        </p>
        <Badges tally={tally} />
      </div>
      <div className="flex flex-col gap-4">
        {canNext ? (
          <Button className="beat !min-h-[76px] text-2xl" quiet onClick={onNext} data-testid="next">
            Spin again
          </Button>
        ) : (
          <p className="text-center text-xl font-bold text-mist">Next spin coming up...</p>
        )}
        {onScores && (
          <Button tone="dark" onClick={onScores} data-testid="result-scores">
            Scoreboard
          </Button>
        )}
      </div>
    </div>
  );
}
