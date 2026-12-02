"use client";

import { useEffect, useState } from "react";
import { LEVELS, timerFor } from "@/lib/cards";
import { buzz, sounds } from "@/lib/sound";
import type { Card, Player } from "@/lib/types";
import { flash, shake } from "./fx";
import { Avatar, Button } from "./ui";

export const LEVEL_COLOUR = { chill: "#00C853", spicy: "#FF2D55", extreme: "#FFD700" } as const;

export function CardFace({ card, compact = false }: { card: Card; compact?: boolean }) {
  const colour = LEVEL_COLOUR[card.level];
  const size = compact ? "text-xl short:text-lg" : card.text.length < 55 ? "text-4xl short:text-3xl" : card.text.length < 95 ? "text-3xl short:text-2xl" : "text-2xl short:text-xl";
  return (
    <article className={`${compact ? "pop" : "flip"} card relative px-5 ${compact ? "pb-4 pt-3" : "pb-6 pt-5 short:pb-4 short:pt-3"}`} style={{ borderColor: colour, boxShadow: `8px 8px 0 0 ${colour}` }}>
      <p className={`${compact ? "mb-2" : "mb-3 short:mb-2"} flex items-center justify-between font-display uppercase`}>
        <span className="text-xl" style={{ color: card.kind === "dare" ? "#FF2D55" : "#C4A5FF" }}>
          {card.kind}
        </span>
        <span className="rounded-full px-3 py-1 text-xs text-night" style={{ background: colour }}>
          {LEVELS.find((l) => l.id === card.level)?.name}
        </span>
      </p>
      <p className={`${size} font-extrabold leading-snug`} data-testid="card-text">
        {card.text}
      </p>
    </article>
  );
}

function Timer({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (left === null || left <= 0) return;
    const timer = window.setTimeout(() => {
      const next = left - 1;
      if (next === 0) {
        sounds.buzzer();
        buzz([200, 80, 200]);
        shake();
      } else if (next <= 5) sounds.count();
      setLeft(next);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  if (left === null) {
    return (
      <Button tone="violet" className="short:!min-h-[48px] short:!text-base" onClick={() => setLeft(seconds)} data-testid="timer">
        Start {seconds} second timer
      </Button>
    );
  }
  return (
    <div className="card flex items-center gap-4 px-4 py-3" role="timer">
      <span className={`w-20 text-center font-display text-5xl tabular-nums ${left <= 5 ? "beat text-pink" : "text-gold"}`}>{left}</span>
      <span className="h-4 flex-1 overflow-hidden rounded-full bg-black">
        <span className="block h-full rounded-full bg-gold transition-[width] duration-1000 ease-linear" style={{ width: `${(left / seconds) * 100}%` }} />
      </span>
      <button type="button" className="quiet" onClick={() => setLeft(null)}>
        {left === 0 ? "Again" : "Stop"}
      </button>
    </div>
  );
}

interface Props {
  player: Player;
  card: Card;
  /** False on the phone of someone who is only watching. */
  canAct: boolean;
  onDone: () => void;
  onRefuse: () => void;
  onSkip: () => void;
  onReport: () => void;
  onRecord: () => void;
}

export function CardView({ player, card, canAct, onDone, onRefuse, onSkip, onReport, onRecord }: Props) {
  const seconds = timerFor(card.text);
  const dare = card.kind === "dare";
  // Every card turns over with a sound; an Extreme one lands like a drum.
  useEffect(() => {
    sounds.flip();
    if (card.level !== "extreme") return;
    sounds.boom();
    flash("#FFD700");
    shake();
    buzz([90, 60, 160]);
  }, [card.id, card.level]);
  return (
    <div className="flex flex-1 flex-col gap-5 short:gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={player.name} colour={player.colour} size={48} />
        <p className="min-w-0 truncate font-display text-2xl uppercase">{player.name}</p>
      </div>
      <CardFace key={card.id} card={card} />
      {seconds && <Timer key={card.id} seconds={seconds} />}
      <div className="mt-auto flex flex-col gap-4 pt-2 short:gap-3 short:pt-0">
        {dare && (
          <Button className="beat !min-h-[76px] !bg-[#ff0f2f] text-2xl short:!min-h-[60px] short:!text-xl" onClick={onRecord} data-testid="record">
            <span className="h-5 w-5 rounded-full border-4 border-white" aria-hidden />
            {canAct ? "Record proof" : "Film this dare"}
          </Button>
        )}
        {canAct && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Button tone="green" onClick={onDone} data-testid="done">
                {dare ? "Done it" : "I answered"}
              </Button>
              <Button tone="dark" onClick={onRefuse} data-testid="refuse">
                Refuse
              </Button>
            </div>
            {card.level === "extreme" && (
              <Button tone="gold" className="short:!min-h-[48px] short:!text-base" onClick={onSkip} data-testid="skip">
                Skip, too much
              </Button>
            )}
          </>
        )}
        <button type="button" className="quiet self-center" onClick={onReport} data-testid="report">
          Report this card
        </button>
      </div>
    </div>
  );
}
