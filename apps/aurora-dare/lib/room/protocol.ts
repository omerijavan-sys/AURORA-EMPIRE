// What phones in a room say to each other. The host's phone holds the game; friends send what they
// tapped, and the host sends everyone the table as it now stands.

import type { Choice, GameState, Level, Unlocks } from "../types";

export interface RoomView extends Pick<GameState, "players" | "tallies" | "phase" | "bottle" | "turns"> {
  unlocks: Unlocks;
}

export type GuestMove =
  | { type: "spin" }
  | { type: "card"; kind: "truth" | "dare"; level: Level }
  | { type: "done" }
  | { type: "refuse" }
  | { type: "skip" }
  | { type: "spinWheel" }
  | { type: "punished" }
  | { type: "proof" };

export type GuestMessage =
  | { t: "hello"; from: string; name: string }
  | { t: "ping"; from: string }
  | { t: "bye"; from: string }
  | { t: "vote"; from: string; choice: Choice; turn: number }
  | { t: "move"; from: string; move: GuestMove };

export type HostMessage =
  | { t: "welcome"; to: string; playerId: string }
  | { t: "reject"; to: string; why: string }
  | { t: "state"; seq: number; view: RoomView }
  /** The host has forgotten this phone: say hello again. */
  | { t: "again"; to: string }
  /** The host took this player off the table. */
  | { t: "kick"; to: string }
  /** The host has just (re)connected: everyone say who is here. */
  | { t: "rollcall" }
  | { t: "closed" };

export type Message = GuestMessage | HostMessage;

export function makeCode(random: () => number): string {
  return `DARE-${1000 + Math.floor(random() * 9000)}`;
}

/** Reads a code however it was typed or pasted: 8821, dare 8821, or the whole link. */
export function readCode(text: string): string | null {
  const found = text.trim().match(/(?:^|dare[\s_-]*|room=(?:dare-)?)(\d{4})(?!\d)/i);
  return found ? `DARE-${found[1]}` : null;
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const short = (v: unknown, max = 40): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const MOVES = new Set(["spin", "card", "done", "refuse", "skip", "spinWheel", "punished", "proof"]);
const LEVELS = new Set(["chill", "spicy", "extreme"]);
const choice = (v: unknown): v is Choice => v === "pass" || v === "fail";

/** Anyone who knows a code can send to it, so what arrives is checked before it is believed. */
export function asGuestMessage(raw: unknown): GuestMessage | null {
  if (!record(raw) || !short(raw.from)) return null;
  switch (raw.t) {
    case "hello":
      return typeof raw.name === "string" && raw.name.length <= 80 ? { t: "hello", from: raw.from, name: raw.name } : null;
    case "ping":
    case "bye":
      return { t: raw.t, from: raw.from };
    case "vote":
      return choice(raw.choice) && typeof raw.turn === "number" ? { t: "vote", from: raw.from, choice: raw.choice, turn: raw.turn } : null;
    case "move": {
      const move = raw.move;
      if (!record(move) || typeof move.type !== "string" || !MOVES.has(move.type)) return null;
      if (move.type === "card") {
        if ((move.kind !== "truth" && move.kind !== "dare") || typeof move.level !== "string" || !LEVELS.has(move.level)) return null;
        return { t: "move", from: raw.from, move: { type: "card", kind: move.kind, level: move.level as Level } };
      }
      return { t: "move", from: raw.from, move: { type: move.type } as GuestMove };
    }
    default:
      return null;
  }
}

const PHASES = new Set(["ready", "spinning", "choose", "card", "vote", "wheel", "result"]);

export function asHostMessage(raw: unknown): HostMessage | null {
  if (!record(raw)) return null;
  switch (raw.t) {
    case "welcome":
      return short(raw.to) && short(raw.playerId) ? { t: "welcome", to: raw.to, playerId: raw.playerId } : null;
    case "reject":
      return short(raw.to) && short(raw.why, 120) ? { t: "reject", to: raw.to, why: raw.why } : null;
    case "again":
    case "kick":
      return short(raw.to) ? { t: raw.t, to: raw.to } : null;
    case "rollcall":
    case "closed":
      return { t: raw.t };
    case "state": {
      const view = raw.view;
      if (typeof raw.seq !== "number" || !record(view) || !Array.isArray(view.players) || view.players.length > 20) return null;
      if (!record(view.tallies) || !record(view.unlocks) || !record(view.phase) || !PHASES.has(view.phase.name as string)) return null;
      if (typeof view.bottle !== "number" || typeof view.turns !== "number") return null;
      return { t: "state", seq: raw.seq, view: view as unknown as RoomView };
    }
    default:
      return null;
  }
}
