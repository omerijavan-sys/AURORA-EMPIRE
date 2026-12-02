// The host's side of a room: who is connected, what they may do, and keeping their screens up to date.

import { checkName } from "../filter";
import { MAX_PLAYERS } from "../game";
import type { Action } from "../game";
import type { GameState, Kind, Level, Unlocks } from "../types";
import { asGuestMessage, type GuestMove, type HostMessage, type RoomView } from "./protocol";

/** How long a silent phone still counts as in the room. */
export const GONE_AFTER = 40_000;
/** How often the host repeats the table when nothing has changed. */
export const HOST_BEAT = 10_000;

export interface HostPorts {
  clock: () => number;
  game: () => GameState;
  unlocks: () => Unlocks;
  act: (action: Action) => void;
  spin: () => void;
  card: (kind: Kind, level: Level) => void;
  wheel: () => void;
  /** Called with the number of friends connected right now. */
  joined: (count: number) => void;
  send: (message: HostMessage) => void;
  newId: () => string;
}

interface Guest {
  playerId: string;
  seen: number;
}

export class Host {
  private guests = new Map<string, Guest>();
  /** Phones the host took off the table. */
  private removed = new Set<string>();
  private seq: number;

  constructor(private ports: HostPorts) {
    // Starting from the clock keeps numbers rising when the host's page is reloaded.
    this.seq = ports.clock();
  }

  /** The players whose own phones are connected. */
  connected(): string[] {
    return [...this.guests.values()].map((g) => g.playerId);
  }

  view(): RoomView {
    const { players, tallies, phase, bottle, turns } = this.ports.game();
    return { players, tallies, phase, bottle, turns, unlocks: this.ports.unlocks() };
  }

  /** Asks every phone to answer now, so a host that reloaded finds its friends at once. */
  rollcall(): void {
    this.ports.send({ t: "rollcall" });
  }

  publish(): void {
    this.ports.send({ t: "state", seq: ++this.seq, view: this.view() });
  }

  /** Run every few seconds: drops silent phones and repeats the table for anyone who missed it. */
  tick(): void {
    const now = this.ports.clock();
    for (const [id, guest] of this.guests) {
      if (now - guest.seen > GONE_AFTER) this.drop(id);
    }
    this.prune();
    this.publish();
  }

  /** A player removed from the table is no longer connected to it. */
  private prune(): void {
    const seated = new Set(this.ports.game().players.map((p) => p.id));
    for (const [id, guest] of this.guests) {
      if (!seated.has(guest.playerId)) {
        this.guests.delete(id);
        this.removed.add(id);
        this.ports.send({ t: "kick", to: id });
      }
    }
  }

  close(): void {
    this.ports.send({ t: "closed" });
    for (const id of [...this.guests.keys()]) this.drop(id);
  }

  receive(raw: unknown): void {
    const message = asGuestMessage(raw);
    if (!message) return;
    this.prune();
    if (message.t === "hello") return this.hello(message.from, message.name);
    const guest = this.guests.get(message.from);
    // A phone the host forgot (after a reload, say) is asked to say hello again.
    if (!guest) {
      if (message.t !== "bye") this.ports.send({ t: this.removed.has(message.from) ? "kick" : "again", to: message.from });
      return;
    }
    guest.seen = this.ports.clock();
    if (message.t === "bye") {
      this.drop(message.from);
      this.publish();
    } else if (message.t === "vote") {
      const game = this.ports.game();
      // A vote sent late must not count towards the next turn.
      if (game.turns === message.turn) this.ports.act({ type: "vote", voterId: guest.playerId, choice: message.choice });
    } else if (message.t === "move") this.move(guest.playerId, message.move);
  }

  private hello(from: string, wanted: string): void {
    const known = this.guests.get(from);
    const game = this.ports.game();
    if (known && game.players.some((p) => p.id === known.playerId)) {
      known.seen = this.ports.clock();
      this.ports.send({ t: "welcome", to: from, playerId: known.playerId });
      this.publish();
      return;
    }
    const checked = checkName(wanted);
    if (!checked.ok) return this.ports.send({ t: "reject", to: from, why: checked.why });
    const same = game.players.find((p) => p.name.toLowerCase() === checked.name.toLowerCase());
    // A removed phone only gets back in if the host types the name in again.
    if (this.removed.has(from) && !same) return this.ports.send({ t: "kick", to: from });
    let playerId: string;
    if (same) {
      if (this.connected().includes(same.id)) return this.ports.send({ t: "reject", to: from, why: `${same.name} is already connected. Use another name.` });
      // A name already typed in by the host is claimed by its owner.
      playerId = same.id;
      this.ports.act({ type: "remote", playerId, remote: true });
    } else {
      if (game.players.length >= MAX_PLAYERS) return this.ports.send({ t: "reject", to: from, why: "This room is full." });
      // New seats wait for the bottle to stop; the friend's phone asks again by itself.
      if (game.phase.name === "spinning") return;
      playerId = this.ports.newId();
      this.ports.act({ type: "add", id: playerId, name: checked.name, remote: true });
    }
    this.removed.delete(from);
    this.guests.set(from, { playerId, seen: this.ports.clock() });
    this.ports.joined(this.guests.size);
    this.ports.send({ t: "welcome", to: from, playerId });
    this.publish();
  }

  private drop(id: string): void {
    const guest = this.guests.get(id);
    if (!guest) return;
    this.guests.delete(id);
    this.ports.act({ type: "remote", playerId: guest.playerId, remote: false });
  }

  private move(playerId: string, move: GuestMove): void {
    const { phase } = this.ports.game();
    const myTurn = "playerId" in phase && phase.playerId === playerId;
    // Anyone may film the person doing the dare.
    if (move.type === "proof") {
      if ((phase.name === "card" || phase.name === "vote") && phase.card.kind === "dare") this.ports.act({ type: "proof", playerId: phase.playerId });
      return;
    }
    if (move.type === "spin") {
      if (phase.name === "ready" || (phase.name === "result" && myTurn)) this.ports.spin();
      return;
    }
    if (!myTurn) return;
    if (move.type === "card") {
      if (phase.name === "choose") this.ports.card(move.kind, move.level);
    } else if (move.type === "spinWheel") {
      if (phase.name === "wheel") this.ports.wheel();
    } else if (move.type === "punished") {
      this.ports.act({ type: "punished" });
    } else this.ports.act({ type: move.type });
  }
}
