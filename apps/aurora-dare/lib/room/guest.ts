// A friend's side of a room: says hello until the host answers, then follows the host's table.

import { asHostMessage, type GuestMessage, type GuestMove, type RoomView } from "./protocol";
import type { Choice } from "../types";

/** How long without word from the host before the screen says so. */
export const QUIET_AFTER = 25_000;
/** How often a seated phone says it is still there. Every message costs quota, so not often. */
export const PING_EVERY = 15_000;

export interface GuestState {
  status: "knocking" | "in" | "rejected" | "kicked" | "closed";
  why: string;
  playerId: string | null;
  view: RoomView | null;
  /** True when the host has not been heard from for a while. */
  quiet: boolean;
}

export interface GuestPorts {
  clock: () => number;
  send: (message: GuestMessage) => void;
  changed: (state: GuestState) => void;
}

export class Guest {
  state: GuestState = { status: "knocking", why: "", playerId: null, view: null, quiet: false };
  private seq = 0;
  private heard: number;
  private spoke = 0;

  constructor(private ports: GuestPorts, private id: string, private name: string) {
    this.heard = ports.clock();
  }

  private set(change: Partial<GuestState>) {
    this.state = { ...this.state, ...change };
    this.ports.changed(this.state);
  }

  private post(message: GuestMessage) {
    this.spoke = this.ports.clock();
    this.ports.send(message);
  }

  /** Run every couple of seconds: knocks until let in, then keeps the seat warm. [now] skips the wait. */
  tick(now = false): void {
    const { status } = this.state;
    if (status === "knocking") this.post({ t: "hello", from: this.id, name: this.name });
    else if (status === "in") {
      if (now || this.ports.clock() - this.spoke >= PING_EVERY) this.post({ t: "ping", from: this.id });
    } else return;
    const quiet = this.ports.clock() - this.heard > QUIET_AFTER;
    if (quiet !== this.state.quiet) this.set({ quiet });
  }

  receive(raw: unknown): void {
    const message = asHostMessage(raw);
    if (!message) return;
    const { status } = this.state;
    if (status === "rejected" || status === "closed" || status === "kicked") return;
    if ("to" in message && message.to !== this.id) return;
    this.heard = this.ports.clock();
    if (message.t === "rollcall") this.post({ t: "hello", from: this.id, name: this.name });
    else if (message.t === "welcome") this.set({ status: "in", playerId: message.playerId, why: "", quiet: false });
    else if (message.t === "reject") this.set({ status: "rejected", why: message.why });
    else if (message.t === "closed") this.set({ status: "closed" });
    else if (message.t === "kick") this.set({ status: "kicked" });
    else if (message.t === "again") {
      // Knock again, which heals a dropped line or a host that reloaded.
      if (status === "in") this.set({ status: "knocking" });
    } else if (message.t === "state") {
      if (message.seq <= this.seq) return;
      this.seq = message.seq;
      // Removed from the table by the host.
      const removed = status === "in" && !message.view.players.some((p) => p.id === this.state.playerId);
      this.set({ view: message.view, quiet: false, ...(removed ? { status: "kicked" as const } : {}) });
    }
  }

  move(move: GuestMove): void {
    if (this.state.status === "in") this.post({ t: "move", from: this.id, move });
  }

  vote(choice: Choice): void {
    if (this.state.status === "in" && this.state.view) this.post({ t: "vote", from: this.id, choice, turn: this.state.view.turns });
  }

  leave(): void {
    this.ports.send({ t: "bye", from: this.id });
  }
}
