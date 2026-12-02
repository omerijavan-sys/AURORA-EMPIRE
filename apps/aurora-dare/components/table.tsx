"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { COLOURS, countVotes, emptyTally, MIN_PLAYERS } from "@/lib/game";
import { spinBottle, spinWheel, swapCard, takeCard } from "@/lib/moves";
import type { HostRoom } from "@/lib/room/use-room";
import { sounds } from "@/lib/sound";
import type { Store } from "@/lib/use-store";
import type { Card, Level } from "@/lib/types";
import { BottleStage } from "./bottle-stage";
import { CardView } from "./card";
import { Choose, Name } from "./choose";
import { confetti, flash, shake } from "./fx";
import { Result } from "./result";
import { RoomSheet } from "./room-sheet";
import { ReportSheet, UnlockSheet } from "./sheets";
import { Button, Screen, SoundButton, TopBar } from "./ui";
import { Vote } from "./vote";
import { PunishmentWheel } from "./wheel";

// The camera is only fetched when someone is about to film.
const DareCam = dynamic(() => import("./dare-cam").then((m) => m.DareCam), { ssr: false });

interface Props {
  store: Store;
  level: Level;
  onLevel: (level: Level) => void;
  room: HostRoom;
  /** Opens the room panel as soon as the table shows. */
  showRoom: boolean;
  onRoomShown: () => void;
  onBack: () => void;
  onPlayers: () => void;
  onScores: () => void;
  onSound: () => void;
  onToast: (text: string) => void;
}

/** How long the winner stays on show before their choice covers the table. */
const REVEAL_MS = 1500;

export function Table({ store, level, onLevel, room, showRoom, onRoomShown, onBack, onPlayers, onScores, onSound, onToast }: Props) {
  const { game, unlocks } = store.saved;
  const phase = game.phase;
  const [revealing, setRevealing] = useState(false);
  const [filming, setFilming] = useState(false);
  const [sheet, setSheet] = useState<{ type: "unlock"; level: Level } | { type: "report"; card: Card } | { type: "room" } | null>(null);
  useEffect(() => {
    if (!showRoom) return;
    setSheet({ type: "room" });
    onRoomShown();
  }, [showRoom, onRoomShown]);
  // The room panel gets out of the way when a friend spins.
  useEffect(() => {
    if (phase.name === "spinning") setSheet(null);
  }, [phase.name]);
  const onRoom = () => setSheet({ type: "room" });

  useEffect(() => {
    if (!revealing) return;
    const timer = window.setTimeout(() => setRevealing(false), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [revealing]);

  const player = "playerId" in phase ? game.players.find((p) => p.id === phase.playerId) ?? null : null;
  const onTable = phase.name === "ready" || phase.name === "spinning" || (phase.name === "choose" && revealing);
  // A new screen starts at its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase.name]);

  const enough = game.players.length >= MIN_PLAYERS;

  // When every friend on a phone has voted, the vote closes by itself.
  const allIn =
    phase.name === "vote" &&
    game.players.some((p) => p.remote && p.id !== phase.playerId) &&
    game.players.every((p) => !p.remote || p.id === phase.playerId || phase.votes[p.id]);
  useEffect(() => {
    if (!allIn) return;
    const timer = window.setTimeout(() => {
      const current = store.now().game.phase;
      if (current.name === "vote") store.act({ type: "decide", choice: countVotes(current.votes) });
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [allIn, store.now, store.act]);

  return (
    <Screen>
      <TopBar
        title={room.code ?? (phase.name === "ready" ? "Spin it" : `Turn ${game.turns + (phase.name === "result" ? 0 : 1)}`)}
        onBack={onBack}
        backLabel="Home"
        right={
          <>
            <button type="button" onClick={onRoom} aria-label="Party room" data-testid="room-button" className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 ${room.code ? "border-green bg-panel text-green" : "border-line bg-panel"}`}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden>
                <circle cx="9" cy="8" r="3.6" />
                <path d="M2.5 19.5c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6v.5h-13z" />
                <circle cx="17" cy="9" r="2.8" />
                <path d="M16.4 13.6c3 .1 5.4 2.2 5.4 5.4v.5h-4.6c0-2.4-.9-4.4-2.5-5.7.5-.1 1.1-.2 1.7-.2Z" />
              </svg>
            </button>
            <SoundButton on={store.saved.sound} onToggle={onSound} />
          </>
        }
      />

      {onTable && (
        <div className="flex flex-1 flex-col">
          <div className="flex min-h-[96px] items-end justify-center text-center" aria-live="polite">
            {phase.name === "choose" && player ? (
              <Name player={player} />
            ) : phase.name === "spinning" ? (
              <p className="beat font-display text-3xl uppercase text-gold">Who&apos;s it gonna be?</p>
            ) : (
              <p className="text-xl font-bold text-mist">{enough ? "Put the phone in the middle." : "Add at least two players."}</p>
            )}
          </div>
          <div className="my-auto">
            <BottleStage
              players={game.players}
              spin={phase.name === "spinning" ? phase.spin : null}
              rest={game.bottle}
              chosenId={phase.name === "choose" ? phase.playerId : null}
              onLanded={(spinId) => {
                store.act({ type: "landed", spinId });
                setRevealing(true);
                shake();
                flash();
                confetti(90);
              }}
              onTap={phase.name === "ready" && enough ? () => spinBottle(store) : undefined}
            />
          </div>
          <div className="flex flex-col gap-4 pt-3">
            {enough ? (
              <Button className="!min-h-[76px] text-3xl" quiet disabled={phase.name !== "ready"} onClick={() => spinBottle(store)} data-testid="spin">
                Spin
              </Button>
            ) : (
              <Button className="!min-h-[76px] text-2xl" onClick={onPlayers}>
                Add players
              </Button>
            )}
            <div className="grid grid-cols-3 gap-3">
              <Button tone="dark" className="!px-1 !text-sm" disabled={phase.name !== "ready"} onClick={onPlayers} data-testid="to-players">
                Players
              </Button>
              <Button tone="dark" className="!px-1 !text-sm" onClick={onRoom} data-testid="to-room">
                Room
              </Button>
              <Button tone="dark" className="!px-1 !text-sm" onClick={onScores} data-testid="to-scores">
                Scores
              </Button>
            </div>
          </div>
        </div>
      )}

      {phase.name === "choose" && !revealing && player && (
        <Choose
          player={player}
          unlocks={unlocks}
          level={level}
          canAct
          onLevel={onLevel}
          onLocked={(locked) => setSheet({ type: "unlock", level: locked })}
          onPick={(kind) => {
            if (!takeCard(store, kind, level)) takeCard(store, kind, "chill");
          }}
          onRefuse={() => store.act({ type: "refuse" })}
        />
      )}

      {phase.name === "card" && player && (
        <CardView
          player={player}
          card={phase.card}
          canAct
          onDone={() => store.act({ type: "done" })}
          onRefuse={() => store.act({ type: "refuse" })}
          onSkip={() => store.act({ type: "skip" })}
          onReport={() => setSheet({ type: "report", card: phase.card })}
          onRecord={() => setFilming(true)}
        />
      )}

      {phase.name === "vote" && player && (
        <Vote
          player={player}
          card={phase.card}
          votes={phase.votes}
          voters={game.players.filter((p) => p.remote && p.id !== player.id)}
          canDecide
          onVote={() => {}}
          onDecide={(choice) => {
            if (choice === "pass") sounds.vote();
            store.act({ type: "decide", choice });
          }}
          onRecord={() => setFilming(true)}
        />
      )}

      {phase.name === "wheel" && player && (
        <PunishmentWheel
          player={player}
          reason={phase.reason}
          wheel={phase.wheel}
          landed={phase.landed}
          canAct
          onSpin={() => spinWheel(store)}
          onLanded={(wheelId) => store.act({ type: "wheelLanded", wheelId })}
          onDone={() => store.act({ type: "punished" })}
        />
      )}

      {phase.name === "result" && player && (
        <Result
          key={game.turns}
          player={player}
          outcome={phase.outcome}
          points={phase.points}
          punishment={phase.punishment}
          tally={game.tallies[player.id] ?? emptyTally()}
          canNext
          onNext={() => {
            if (!spinBottle(store)) store.act({ type: "next" });
          }}
          onScores={onScores}
        />
      )}

      {filming && (phase.name === "card" || phase.name === "vote") && player && (
        <DareCam
          name={player.name}
          colour={COLOURS[player.colour % COLOURS.length]}
          text={phase.card.text}
          onRecorded={() => store.act({ type: "proof", playerId: player.id })}
          onClose={(recorded) => {
            setFilming(false);
            // A filmed dare is a done dare: straight to the vote.
            if (recorded) store.act({ type: "done" });
          }}
        />
      )}

      {sheet?.type === "unlock" && (
        <UnlockSheet
          store={store}
          level={sheet.level}
          onRoom={onRoom}
          onClose={() => setSheet(null)}
          onOpened={(opened) => {
            onLevel(opened);
            setSheet(null);
            onToast("Spicy is open. Careful.");
          }}
        />
      )}
      {sheet?.type === "room" && <RoomSheet store={store} room={room} onClose={() => setSheet(null)} onToast={onToast} />}
      {sheet?.type === "report" && <ReportSheet store={store} card={sheet.card} onClose={() => setSheet(null)} onReported={() => swapCard(store)} />}
    </Screen>
  );
}
