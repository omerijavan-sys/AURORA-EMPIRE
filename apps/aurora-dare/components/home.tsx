"use client";

import { useEffect, useState } from "react";
import { countdown, dropAt, liveRun } from "@/lib/drop";
import { COLOURS } from "@/lib/game";
import type { Store } from "@/lib/use-store";
import { BottleStage } from "./bottle-stage";
import { Button, Screen, SoundButton } from "./ui";

/** Eight empty seats so the front page shows the table at its most colourful. */
const SHOW = COLOURS.slice(0, 8).map((_, i) => ({ id: `show-${i}`, name: "", colour: i }));

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <h1 className="text-center font-display uppercase leading-none" aria-label="Aurora Dare">
      <span aria-hidden className={`block tracking-[0.18em] text-white ${small ? "text-base" : "text-2xl"}`}>
        Aurora
      </span>
      <span
        aria-hidden
        className={`block text-gold ${small ? "text-4xl" : "text-[clamp(3.5rem,min(20vw,11vh),6.5rem)]"}`}
        style={{ textShadow: small ? "3px 3px 0 #FF2D55" : "5px 5px 0 #FF2D55, 10px 10px 0 #7C3AED" }}
      >
        Dare
      </span>
    </h1>
  );
}

export function useNow(every = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

interface Props {
  store: Store;
  onPlay: () => void;
  onJoin: () => void;
  onDaily: () => void;
  onScores: () => void;
  onSound: () => void;
}

export function Home({ store, onPlay, onJoin, onDaily, onScores, onSound }: Props) {
  const now = useNow();
  const drop = now === null ? null : dropAt(now);
  const left = drop && now !== null ? countdown(drop.endsAt - now) : null;
  const run = drop ? liveRun(store.saved.streak, drop.day) : 0;
  const crew = store.saved.game.players.length;
  return (
    <Screen>
      <div className="flex justify-end">
        <SoundButton on={store.saved.sound} onToggle={onSound} />
      </div>
      <div className="-mt-3">
        <Logo />
      </div>
      <p className="mt-4 text-center text-base font-bold text-mist">One phone. Your whole crew. Total chaos.</p>
      <div className="mx-auto w-full max-w-[min(320px,34vh)]">
        <BottleStage players={SHOW} spin={null} rest={38} chosenId={null} onTap={onPlay} bare />
      </div>
      <div className="mt-auto flex flex-col gap-4">
        <Button className="beat !min-h-[72px] text-3xl" onClick={onPlay} data-testid="play">
          {crew >= 2 ? `Play (${crew} in)` : "Play now"}
        </Button>
        <button type="button" onClick={onDaily} className="card flex items-center gap-3 !border-gold px-4 py-3 text-left" data-testid="daily">
          <span className="min-w-0 flex-1">
            <span className="block font-display text-lg uppercase text-gold">Today&apos;s dare</span>
            <span className="block text-sm font-bold text-mist">{run > 0 ? `Your streak: ${run} day${run === 1 ? "" : "s"}` : "Gone in 24 hours"}</span>
          </span>
          <span className="font-display text-xl tabular-nums" suppressHydrationWarning>
            {left ? `${left.hours}:${left.minutes}:${left.seconds}` : "7PM"}
          </span>
        </button>
        <div className="grid grid-cols-2 gap-3">
          <Button tone="violet" onClick={onJoin} data-testid="join">
            Join room
          </Button>
          <Button tone="dark" onClick={onScores} data-testid="scores">
            Leaders
          </Button>
        </div>
        <p className="text-center text-sm font-bold text-mist">16+. Play safe, respect friends, no bullying.</p>
      </div>
    </Screen>
  );
}

export function Gate({ onAccept }: { onAccept: () => void }) {
  const [young, setYoung] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-label="Before you play" className="fixed inset-0 z-50 overflow-y-auto bg-night">
      <Screen className="justify-center gap-6">
        <Logo />
        {young ? (
          <div className="card p-5 text-center">
            <p className="font-display text-2xl uppercase">See you later</p>
            <p className="mt-2 text-lg font-bold text-mist">Aurora Dare is for people aged 16 and up.</p>
            <button type="button" className="quiet mt-3" onClick={() => setYoung(false)}>
              I tapped that by mistake
            </button>
          </div>
        ) : (
          <>
            <div className="card p-5">
              <p className="font-display text-2xl uppercase text-gold">16+ only</p>
              <p className="mt-2 text-xl font-bold">Play safe, respect friends, no bullying.</p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-base font-bold text-mist">
                <li>Nobody is forced. Anyone can refuse.</li>
                <li>Ask before you film or post someone.</li>
                <li>Stop any dare that feels unsafe or unkind.</li>
              </ul>
            </div>
            <div className="flex flex-col gap-4">
              <Button tone="green" className="!min-h-[68px]" onClick={onAccept} data-testid="accept">
                I&apos;m 16+, I&apos;m in
              </Button>
              <Button tone="dark" onClick={() => setYoung(true)}>
                I&apos;m under 16
              </Button>
            </div>
          </>
        )}
      </Screen>
    </div>
  );
}
