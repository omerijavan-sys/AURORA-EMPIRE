"use client";

import { useState } from "react";
import { homeUrl, shareText, whatsappLink } from "@/lib/share";
import { sounds } from "@/lib/sound";
import type { Store } from "@/lib/use-store";
import type { Card, Level } from "@/lib/types";
import { confetti } from "./fx";
import { Button, Sheet } from "./ui";

export const SUPPORT = "support@primegramx.co.ke";
export const INVITE = "Aurora Dare: truth or dare in Sheng. Spin the bottle if you're brave.";

/** What a locked level needs, and the button that gets it. */
export function UnlockSheet({ store, level, onRoom, onClose, onOpened }: { store: Store; level: Level; onRoom: () => void; onClose: () => void; onOpened: (level: Level) => void }) {
  const joined = Math.min(3, store.saved.unlocks.joined);
  function shared() {
    store.update((s) => ({ unlocks: { ...s.unlocks, shares: s.unlocks.shares + 1 } }));
    sounds.fanfare();
    confetti(120);
    onOpened("spicy");
  }
  if (level === "spicy") {
    return (
      <Sheet title="Unlock Spicy" onClose={onClose}>
        <p className="mb-5 text-lg font-bold text-mist">Share the game once and Spicy stays open on this phone.</p>
        <div className="flex flex-col gap-4">
          <a className="btn btn-green" href={typeof window === "undefined" ? "#" : whatsappLink(`${INVITE} ${homeUrl()}`)} target="_blank" rel="noreferrer" onClick={shared} data-testid="share-whatsapp">
            Share on WhatsApp
          </a>
          <Button
            tone="violet"
            data-testid="share-other"
            onClick={async () => {
              const result = await shareText("Aurora Dare", INVITE, homeUrl());
              if (result === "shared" || result === "copied") shared();
            }}
          >
            Share another way
          </Button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Unlock Extreme" onClose={onClose}>
      <p className="text-lg font-bold text-mist">Extreme opens when 3 friends join your room on their own phones.</p>
      <p className="my-4 text-center font-display text-4xl text-gold" data-testid="joined">
        {joined} of 3
      </p>
      <Button tone="gold" className="w-full" onClick={onRoom} data-testid="open-room">
        Open a room
      </Button>
    </Sheet>
  );
}

const REASONS = ["It could hurt someone", "Mean or bullying", "Sexual or disgusting", "Something else"];

export function ReportSheet({ store, card, onClose, onReported }: { store: Store; card: Card; onClose: () => void; onReported: () => void }) {
  const [why, setWhy] = useState<string | null>(null);
  const mail = `mailto:${SUPPORT}?subject=${encodeURIComponent("Aurora Dare card report")}&body=${encodeURIComponent(`Card ${card.id} (${card.level} ${card.kind}): ${card.text}\nReason: ${why}`)}`;
  return (
    <Sheet title="Report card" onClose={onClose}>
      {why === null ? (
        <div className="flex flex-col gap-4">
          <p className="text-base font-bold text-mist">&ldquo;{card.text}&rdquo;</p>
          {REASONS.map((reason) => (
            <Button
              key={reason}
              tone="dark"
              className="!text-base"
              onClick={() => {
                store.update((s) => ({ reports: [...s.reports.slice(-199), { card, why: reason, at: Date.now() }] }));
                setWhy(reason);
                onReported();
              }}
            >
              {reason}
            </Button>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-4" data-testid="reported">
          <p className="text-lg font-bold">That card is hidden on this phone for good.</p>
          <p className="text-base font-bold text-mist">Email it to Aurora so it can be removed for everyone.</p>
          <a className="btn btn-violet" href={mail}>
            Email the report
          </a>
          <Button tone="green" onClick={onClose}>
            Back to the game
          </Button>
        </div>
      )}
    </Sheet>
  );
}
