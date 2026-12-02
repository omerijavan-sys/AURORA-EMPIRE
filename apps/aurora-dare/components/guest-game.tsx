"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { checkName, NAME_LIMIT } from "@/lib/filter";
import { COLOURS, emptyTally } from "@/lib/game";
import { readCode } from "@/lib/room/protocol";
import { useGuestRoom } from "@/lib/room/use-room";
import type { Store } from "@/lib/use-store";
import type { Card, Level } from "@/lib/types";
import { BottleStage } from "./bottle-stage";
import { CardView } from "./card";
import { Choose, Name } from "./choose";
import { confetti, flash, shake } from "./fx";
import { Result } from "./result";
import { ReportSheet } from "./sheets";
import { Button, Screen, SoundButton, TopBar } from "./ui";
import { Vote } from "./vote";
import { PunishmentWheel } from "./wheel";

const DareCam = dynamic(() => import("./dare-cam").then((m) => m.DareCam), { ssr: false });

interface Props {
  store: Store;
  /** The code from the link, if the friend came in through one. */
  code: string | null;
  onLeave: () => void;
  onSound: () => void;
  onToast: (text: string) => void;
}

export function GuestGame({ store, code: linked, onLeave, onSound, onToast }: Props) {
  const [seat, setSeat] = useState<{ code: string; name: string } | null>(null);
  const [codeText, setCodeText] = useState(linked ?? "");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (store.ready) setName((n) => n || store.saved.myName);
  }, [store.ready, store.saved.myName]);
  useEffect(() => setCodeText(linked ?? ""), [linked]);

  const { state, link, guest } = useGuestRoom(seat);

  if (!seat || state.status === "rejected") {
    return (
      <Screen>
        <TopBar title="Join a room" onBack={onLeave} />
        <form
          className="my-auto flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            const code = readCode(codeText);
            if (!code) return setProblem("Type the 4 numbers of the room code.");
            const checked = checkName(name);
            if (!checked.ok) return setProblem(checked.why);
            setProblem("");
            store.update(() => ({ myName: checked.name }));
            // A rejected knock is tried afresh, even with the same words.
            setSeat(null);
            window.setTimeout(() => setSeat({ code, name: checked.name }), 0);
          }}
        >
          <label className="block">
            <span className="mb-2 block font-display text-lg uppercase">Room code</span>
            <input className="field text-center font-display !text-3xl uppercase" value={codeText} onChange={(e) => setCodeText(e.target.value)} placeholder="DARE-0000" inputMode={codeText ? "text" : "numeric"} maxLength={200} autoComplete="off" autoFocus={!linked} data-testid="join-code" />
          </label>
          <label className="block">
            <span className="mb-2 block font-display text-lg uppercase">Your name</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_LIMIT} autoComplete="nickname" autoFocus={!!linked} data-testid="join-name" />
          </label>
          <p role="alert" className="min-h-[24px] text-center text-base font-bold text-pink" data-testid="join-problem">
            {problem || (state.status === "rejected" ? state.why : "")}
          </p>
          <Button type="submit" className="!min-h-[68px] text-2xl" data-testid="join-go">
            Join the chaos
          </Button>
        </form>
      </Screen>
    );
  }

  if (state.status === "closed" || state.status === "kicked") {
    return (
      <Screen className="justify-center gap-6 text-center">
        <p className="font-display text-3xl uppercase leading-tight">{state.status === "closed" ? "The host closed the room" : "The host removed you from the table"}</p>
        <Button onClick={onLeave}>Back home</Button>
      </Screen>
    );
  }

  const view = state.view;
  if (state.status !== "in" || !view || !state.playerId) {
    return (
      <Screen className="justify-center gap-6 text-center">
        <p className="beat font-display text-3xl uppercase text-gold">Knocking on {seat.code}...</p>
        <p className="text-lg font-bold text-mist" data-testid="knocking">
          {link === "offline" ? "No connection. Check your data or Wi-Fi." : "Make sure the host has the room open and the code is right."}
        </p>
        <Button
          tone="dark"
          onClick={() => {
            setSeat(null);
          }}
        >
          Change code
        </Button>
      </Screen>
    );
  }

  return (
    <Seated
      key={seat.code}
      store={store}
      code={seat.code}
      view={view}
      me={state.playerId}
      quiet={state.quiet || link !== "online"}
      move={(move) => guest.current?.move(move)}
      vote={(choice) => guest.current?.vote(choice)}
      onLeave={onLeave}
      onSound={onSound}
      onToast={onToast}
    />
  );
}

type Guestly = NonNullable<ReturnType<typeof useGuestRoom>["guest"]["current"]>;

function Seated({
  store, code, view, me, quiet, move, vote, onLeave, onSound, onToast,
}: {
  store: Store;
  code: string;
  view: NonNullable<ReturnType<typeof useGuestRoom>["state"]["view"]>;
  me: string;
  quiet: boolean;
  move: Guestly["move"];
  vote: Guestly["vote"];
  onLeave: () => void;
  onSound: () => void;
  onToast: (text: string) => void;
}) {
  const { phase, players } = view;
  const [level, setLevel] = useState<Level>("chill");
  const [filming, setFilming] = useState(false);
  const [report, setReport] = useState<Card | null>(null);
  // This phone plays each spin to its end, even if the host's news of the landing arrives first.
  const [landed, setLanded] = useState<number | null>(null);
  const [spinning, setSpinning] = useState<Extract<typeof phase, { name: "spinning" }>["spin"] | null>(null);
  const [revealing, setRevealing] = useState(false);

  if (phase.name === "spinning" && phase.spin.id !== spinning?.id && phase.spin.id !== landed) setSpinning(phase.spin);
  // A spin that no longer matters (a player left, say) is dropped.
  if (spinning && phase.name !== "spinning" && phase.name !== "choose") setSpinning(null);

  useEffect(() => {
    if (!revealing) return;
    const timer = window.setTimeout(() => setRevealing(false), 1500);
    return () => window.clearTimeout(timer);
  }, [revealing]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [phase.name]);

  const mine = players.find((p) => p.id === me);
  const player = "playerId" in phase ? players.find((p) => p.id === phase.playerId) ?? null : null;
  const myTurn = !!player && player.id === me;
  const onTable = !!spinning || revealing || phase.name === "ready" || phase.name === "spinning";
  const chosen = !spinning && phase.name === "choose" ? phase.playerId : null;

  return (
    <Screen>
      <TopBar title={code} onBack={onLeave} backLabel="Leave room" right={<SoundButton on={store.saved.sound} onToggle={onSound} />} />
      <p className="-mt-2 mb-2 text-sm font-bold text-mist" data-testid="me">
        You are{" "}
        <span className="font-display" style={{ color: COLOURS[(mine?.colour ?? 0) % COLOURS.length] }}>
          {mine?.name}
        </span>
        {quiet && <span className="ml-2 text-pink">Waiting for the host&apos;s phone...</span>}
      </p>

      {onTable && (
        <div className="flex flex-1 flex-col">
          <div className="flex min-h-[96px] items-end justify-center text-center" aria-live="polite">
            {chosen && player ? (
              <Name player={player}>{myTurn && <p className="font-display text-xl uppercase text-gold">That&apos;s you!</p>}</Name>
            ) : spinning || phase.name === "spinning" ? (
              <p className="beat font-display text-3xl uppercase text-gold">Who&apos;s it gonna be?</p>
            ) : (
              <p className="text-xl font-bold text-mist">Waiting for the spin.</p>
            )}
          </div>
          <div className="my-auto">
            <BottleStage
              players={players}
              spin={spinning}
              rest={spinning ? spinning.to % 360 : view.bottle}
              chosenId={chosen}
              myId={me}
              onLanded={(id) => {
                setLanded(id);
                setSpinning(null);
                setRevealing(true);
                shake();
                flash();
                confetti(90);
              }}
            />
          </div>
          <Button className="!min-h-[72px] text-3xl" quiet disabled={phase.name !== "ready" || !!spinning} onClick={() => move({ type: "spin" })} data-testid="guest-spin">
            Spin
          </Button>
        </div>
      )}

      {!onTable && phase.name === "choose" && player && (
        <Choose
          player={player}
          unlocks={view.unlocks}
          level={level}
          canAct={myTurn}
          onLevel={setLevel}
          onLocked={() => onToast("The host's phone unlocks that level.")}
          onPick={(kind) => move({ type: "card", kind, level })}
          onRefuse={() => move({ type: "refuse" })}
        />
      )}

      {!onTable && phase.name === "card" && player && (
        <CardView
          player={player}
          card={phase.card}
          canAct={myTurn}
          onDone={() => move({ type: "done" })}
          onRefuse={() => move({ type: "refuse" })}
          onSkip={() => move({ type: "skip" })}
          onReport={() => setReport(phase.card)}
          onRecord={() => setFilming(true)}
        />
      )}

      {!onTable && phase.name === "vote" && player && (
        <Vote player={player} card={phase.card} votes={phase.votes} voters={players.filter((p) => p.remote && p.id !== player.id)} canDecide={false} voterId={myTurn ? null : me} onVote={vote} onDecide={() => {}} onRecord={() => setFilming(true)} />
      )}

      {!onTable && phase.name === "wheel" && player && (
        <PunishmentWheel player={player} reason={phase.reason} wheel={phase.wheel} landed={false} canAct={myTurn} onSpin={() => move({ type: "spinWheel" })} onLanded={() => {}} onDone={() => move({ type: "punished" })} />
      )}

      {!onTable && phase.name === "result" && player && (
        <Result key={view.turns} player={player} outcome={phase.outcome} points={phase.points} punishment={phase.punishment} tally={view.tallies[player.id] ?? emptyTally()} canNext={myTurn} onNext={() => move({ type: "spin" })} />
      )}

      {filming && (phase.name === "card" || phase.name === "vote") && player && (
        <DareCam name={player.name} colour={COLOURS[player.colour % COLOURS.length]} text={phase.card.text} onRecorded={() => move({ type: "proof" })} onClose={() => setFilming(false)} />
      )}

      {report && <ReportSheet store={store} card={report} onClose={() => setReport(null)} onReported={() => {}} />}
    </Screen>
  );
}
