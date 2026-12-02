"use client";

import { useRef, useState } from "react";
import { checkName, NAME_LIMIT } from "@/lib/filter";
import { MAX_PLAYERS, MIN_PLAYERS } from "@/lib/game";
import { randomId } from "@/lib/random";
import { sounds } from "@/lib/sound";
import type { Store } from "@/lib/use-store";
import { Avatar, Button, Screen, TopBar } from "./ui";

interface Props {
  store: Store;
  onBack: () => void;
  onStart: () => void;
  onRoom: () => void;
  roomCode: string | null;
}

export function Players({ store, onBack, onStart, onRoom, roomCode }: Props) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const players = store.saved.game.players;
  const full = players.length >= MAX_PLAYERS;

  /** Takes one name, or several split by commas. */
  function add(raw: string) {
    const parts = raw.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
    if (!parts.length) {
      setProblem("Type a name first.");
      return;
    }
    const left: string[] = [];
    let why = "";
    for (const part of parts) {
      const game = store.now().game;
      if (game.players.length >= MAX_PLAYERS) {
        why = `The table is full at ${MAX_PLAYERS}.`;
        break;
      }
      const checked = checkName(part, game.players.map((p) => p.name));
      if (checked.ok) {
        store.act({ type: "add", id: randomId(), name: checked.name });
        sounds.vote();
      } else {
        why = checked.why;
        left.push(part);
      }
    }
    setText(left.join(", "));
    setProblem(why);
    input.current?.focus();
  }

  return (
    <Screen>
      <TopBar title="Who's playing?" onBack={onBack} />
      <form
        className="flex gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          add(text);
        }}
      >
        <input
          ref={input}
          className="field"
          value={text}
          onChange={(event) => {
            const value = event.target.value;
            setProblem("");
            // A typed comma adds the name straight away.
            if (/[,;]\s*$/.test(value) && value.trim().length > 1) add(value);
            else setText(value);
          }}
          placeholder="Name, then enter"
          aria-label="Player name"
          maxLength={120}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          autoFocus
          disabled={full}
          data-testid="name"
        />
        <Button tone="violet" type="submit" quiet disabled={full} className="shrink-0" data-testid="add">
          Add
        </Button>
      </form>
      <p role="alert" className="min-h-[28px] pt-1 text-base font-bold text-pink">
        {problem}
      </p>

      {players.length === 0 ? (
        <div className="grid flex-1 place-items-center px-4 text-center">
          <div>
            <p className="font-display text-3xl uppercase leading-tight">Call out the names</p>
            <p className="mt-3 text-lg font-bold text-mist">Tip: type Brian, Akinyi, Mo to add three at once. Names up to {NAME_LIMIT} letters.</p>
          </div>
        </div>
      ) : (
        <ul className="mb-4 flex flex-col gap-2" data-testid="players">
          {players.map((player) => (
            <li key={player.id} className="pop card flex items-center gap-3 py-2 pl-3 pr-1">
              <Avatar name={player.name} colour={player.colour} />
              <span className="min-w-0 flex-1 truncate font-display text-lg">{player.name}</span>
              {player.remote && <span className="rounded-full bg-green px-2 py-0.5 text-xs font-black text-night">On phone</span>}
              <button type="button" aria-label={`Remove ${player.name}`} className="grid h-11 w-11 place-items-center rounded-full text-2xl font-black text-mist" onClick={() => store.act({ type: "remove", playerId: player.id })}>
                &times;
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="sticky bottom-0 mt-auto flex flex-col gap-4 bg-night/95 pb-2 pt-3">
        <Button className="!min-h-[68px] text-2xl" disabled={players.length < MIN_PLAYERS} onClick={onStart} data-testid="start">
          {players.length < MIN_PLAYERS ? `Add ${MIN_PLAYERS - players.length} more` : `Let's spin (${players.length})`}
        </Button>
        <Button tone="dark" onClick={onRoom} data-testid="make-room">
          {roomCode ? `Room ${roomCode}` : "Friends join on their phones"}
        </Button>
      </div>
    </Screen>
  );
}
