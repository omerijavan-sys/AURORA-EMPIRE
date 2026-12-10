"use client";

import { ChevronLeft, ChevronRight, RotateCcw, Shuffle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Flashcard } from "@/lib/notes/extract";

/** Interactive flip cards: click or press Space to flip, arrows to move. */
export function Flashcards({ cards }: { cards: Flashcard[] }) {
  const [order, setOrder] = useState(() => cards.map((_, i) => i));
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<Set<number>>(new Set());
  useEffect(() => {
    setOrder(cards.map((_, i) => i));
    setAt(0);
    setFlipped(false);
    setKnown(new Set());
  }, [cards]);

  const card = useMemo(() => cards[order[at]], [cards, order, at]);
  const go = (d: number) => {
    setFlipped(false);
    setAt((a) => (a + d + order.length) % order.length);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,[contenteditable]")) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === " " && t.closest("[data-flashcards]")) {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!cards.length) return <p className="p-4 text-sm text-white/45">No flashcards yet. They come from definitions and key points in the transcript.</p>;

  return (
    <div data-flashcards className="space-y-4">
      <div className="perspective">
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className={`preserve-3d relative block h-60 w-full transition-transform duration-500 ${flipped ? "rotate-y-180" : ""}`}
          aria-label={flipped ? "Show question" : "Show answer"}
        >
          <span className="backface-hidden glow-gold absolute inset-0 flex flex-col rounded-3xl border border-gold/30 bg-gradient-to-br from-gold/15 via-charcoal to-charcoal p-6 text-left">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold/80">{card.kind === "definition" ? "Define" : "Fill the blank"}</span>
            <span className="mt-auto mb-auto text-lg font-semibold leading-snug text-white sm:text-xl">{card.front}</span>
            <span className="text-[11px] text-white/35">Tap to flip</span>
          </span>
          <span className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col overflow-y-auto rounded-3xl border border-white/10 bg-charcoal p-6 text-left">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald/80">Answer</span>
            <span className="mt-auto mb-auto text-base leading-relaxed text-white/90">{card.back}</span>
          </span>
        </button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => go(-1)} className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 hover:text-white" aria-label="Previous card">
          <ChevronLeft className="size-5" />
        </button>
        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-white/50">
            {at + 1} / {order.length} · {known.size} known
          </span>
          <button
            type="button"
            onClick={() => {
              setKnown((k) => new Set(k).add(order[at]));
              go(1);
            }}
            className="rounded-full border border-emerald/40 bg-emerald/10 px-3 py-1.5 text-xs font-semibold text-emerald"
          >
            Got it
          </button>
          <button
            type="button"
            onClick={() => {
              setOrder((o) => [...o].sort(() => Math.random() - 0.5));
              setAt(0);
              setFlipped(false);
            }}
            className="grid size-8 place-items-center rounded-full text-white/50 hover:text-white"
            aria-label="Shuffle"
          >
            <Shuffle className="size-4" />
          </button>
          <button type="button" onClick={() => (setKnown(new Set()), setAt(0), setFlipped(false))} className="grid size-8 place-items-center rounded-full text-white/50 hover:text-white" aria-label="Restart">
            <RotateCcw className="size-4" />
          </button>
        </div>
        <button type="button" onClick={() => go(1)} className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 hover:text-white" aria-label="Next card">
          <ChevronRight className="size-5" />
        </button>
      </div>
    </div>
  );
}
