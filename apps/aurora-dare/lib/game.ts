// The rules of a night of Aurora Dare. No screen, clock or luck in here: anything random comes in with
// the action, so the same actions always give the same game.

import { PUNISHMENTS } from "./content/punishments";
import type { Card, Choice, GameState, Outcome, Player, Spin, Tally, WheelSpin } from "./types";

export const MAX_PLAYERS = 14;
export const MIN_PLAYERS = 2;
export const COLOURS = ["#FF2D55", "#7C3AED", "#FFD700", "#00C853", "#00D4FF", "#FF8A00", "#FF5CF0", "#B8FF3D", "#4D7CFF", "#FF6B6B", "#2EE6C9", "#C77DFF", "#FFB3C1", "#E8E8E8"];

export const emptyTally = (): Tally => ({ truths: 0, dares: 0, passed: 0, failed: 0, refused: 0, skipped: 0, proofs: 0, points: 0 });

export const newGame = (): GameState => ({
  players: [], tallies: {}, phase: { name: "ready" }, bottle: 0, lastWinnerId: null, used: [], turns: 0, counter: 0,
});

export function pointsFor(card: Pick<Card, "kind" | "level">): number {
  const step = card.level === "chill" ? 0 : card.level === "spicy" ? 1 : 2;
  return card.kind === "dare" ? 1 + step : card.level === "extreme" ? 2 : 1;
}

export type Action =
  | { type: "add"; id: string; name: string; remote?: boolean }
  | { type: "remove"; playerId: string }
  | { type: "remote"; playerId: string; remote: boolean }
  | { type: "spin"; spin: Spin }
  | { type: "landed"; spinId: number }
  | { type: "card"; card: Card }
  | { type: "done" }
  | { type: "refuse" }
  | { type: "skip" }
  | { type: "proof"; playerId: string }
  | { type: "vote"; voterId: string; choice: Choice }
  | { type: "decide"; choice: Choice }
  | { type: "wheel"; wheel: WheelSpin }
  | { type: "wheelLanded"; wheelId: number }
  | { type: "punished" }
  | { type: "next" }
  | { type: "newNight" };

function freeColour(players: Player[]): number {
  const taken = new Set(players.map((p) => p.colour));
  const free = COLOURS.findIndex((_, i) => !taken.has(i));
  return free < 0 ? players.length % COLOURS.length : free;
}

function bump(state: GameState, playerId: string, change: Partial<Tally>): GameState["tallies"] {
  const old = state.tallies[playerId] ?? emptyTally();
  const next = { ...old };
  for (const key of Object.keys(change) as (keyof Tally)[]) next[key] = old[key] + (change[key] ?? 0);
  return { ...state.tallies, [playerId]: next };
}

function finish(state: GameState, playerId: string, outcome: Outcome, points: number, punishment: number | null, change: Partial<Tally>): GameState {
  return {
    ...state,
    tallies: bump(state, playerId, change),
    phase: { name: "result", playerId, outcome, points, punishment },
    turns: state.turns + 1,
  };
}

export function play(state: GameState, action: Action): GameState {
  const phase = state.phase;
  switch (action.type) {
    case "add": {
      if (state.players.length >= MAX_PLAYERS || state.players.some((p) => p.id === action.id)) return state;
      // The seats move when someone joins, so nobody joins while the bottle is turning.
      if (phase.name === "spinning") return state;
      const player: Player = { id: action.id, name: action.name, colour: freeColour(state.players), remote: action.remote };
      return { ...state, players: [...state.players, player], tallies: { ...state.tallies, [player.id]: state.tallies[player.id] ?? emptyTally() } };
    }
    case "remove": {
      if (!state.players.some((p) => p.id === action.playerId)) return state;
      const players = state.players.filter((p) => p.id !== action.playerId);
      const theirTurn = "playerId" in phase && phase.playerId === action.playerId;
      const spinning = phase.name === "spinning";
      return {
        ...state,
        players,
        phase: theirTurn || spinning ? { name: "ready" } : phase,
        lastWinnerId: state.lastWinnerId === action.playerId ? null : state.lastWinnerId,
      };
    }
    case "remote":
      return { ...state, players: state.players.map((p) => (p.id === action.playerId ? { ...p, remote: action.remote } : p)) };
    case "spin":
      if (phase.name !== "ready" && phase.name !== "result") return state;
      if (state.players.length < MIN_PLAYERS || !state.players.some((p) => p.id === action.spin.winnerId)) return state;
      return { ...state, phase: { name: "spinning", spin: action.spin }, counter: action.spin.id };
    case "landed":
      if (phase.name !== "spinning" || phase.spin.id !== action.spinId) return state;
      return {
        ...state,
        bottle: ((phase.spin.to % 360) + 360) % 360,
        lastWinnerId: phase.spin.winnerId,
        phase: { name: "choose", playerId: phase.spin.winnerId },
      };
    case "card": {
      // A first card after choosing, or a replacement for one that was reported.
      if (phase.name !== "choose" && phase.name !== "card") return state;
      return {
        ...state,
        used: [...state.used.slice(-600), action.card.id],
        phase: { name: "card", playerId: phase.playerId, card: action.card },
      };
    }
    case "done":
      if (phase.name !== "card") return state;
      return { ...state, phase: { name: "vote", playerId: phase.playerId, card: phase.card, votes: {} } };
    case "refuse":
      if (phase.name !== "card" && phase.name !== "choose") return state;
      return {
        ...state,
        tallies: bump(state, phase.playerId, { refused: 1 }),
        phase: { name: "wheel", playerId: phase.playerId, reason: "refused", wheel: null, landed: false },
      };
    case "skip":
      // "Too much" is always free on Extreme: no points, no forfeit, no shame.
      if (phase.name !== "card" || phase.card.level !== "extreme") return state;
      return finish(state, phase.playerId, "skipped", 0, null, { skipped: 1 });
    case "proof":
      return state.players.some((p) => p.id === action.playerId) ? { ...state, tallies: bump(state, action.playerId, { proofs: 1 }) } : state;
    case "vote": {
      if (phase.name !== "vote" || action.voterId === phase.playerId) return state;
      if (!state.players.some((p) => p.id === action.voterId)) return state;
      return { ...state, phase: { ...phase, votes: { ...phase.votes, [action.voterId]: action.choice } } };
    }
    case "decide": {
      if (phase.name !== "vote") return state;
      const kind: Partial<Tally> = phase.card.kind === "dare" ? { dares: 1 } : { truths: 1 };
      if (action.choice === "pass") {
        const points = pointsFor(phase.card);
        return finish(state, phase.playerId, "passed", points, null, { ...kind, passed: 1, points });
      }
      return {
        ...state,
        tallies: bump(state, phase.playerId, { ...kind, failed: 1 }),
        phase: { name: "wheel", playerId: phase.playerId, reason: "failed", wheel: null, landed: false },
      };
    }
    case "wheel":
      if (phase.name !== "wheel" || phase.wheel) return state;
      return { ...state, counter: action.wheel.id, phase: { ...phase, wheel: action.wheel } };
    case "wheelLanded":
      if (phase.name !== "wheel" || phase.wheel?.id !== action.wheelId) return state;
      return { ...state, phase: { ...phase, landed: true } };
    case "punished": {
      if (phase.name !== "wheel" || !phase.wheel || !phase.landed) return state;
      const index = phase.wheel.slices[phase.wheel.winner];
      return finish(state, phase.playerId, phase.reason, 0, PUNISHMENTS[index] ? index : null, {});
    }
    case "next":
      if (phase.name !== "result") return state;
      return { ...state, phase: { name: "ready" } };
    case "newNight":
      return { ...newGame(), players: state.players, tallies: Object.fromEntries(state.players.map((p) => [p.id, emptyTally()])), counter: state.counter };
  }
}

/** The verdict a set of votes gives. A tie goes to the player. */
export function countVotes(votes: Record<string, Choice>): Choice {
  const list = Object.values(votes);
  return list.filter((v) => v === "fail").length > list.filter((v) => v === "pass").length ? "fail" : "pass";
}

/** A saved game can be picked up again; anything half-moving is brought to rest. */
export function settle(state: GameState): GameState {
  const phase = state.phase;
  if (phase.name === "spinning") return play(state, { type: "landed", spinId: phase.spin.id });
  if (phase.name === "wheel" && phase.wheel && !phase.landed) return play(state, { type: "wheelLanded", wheelId: phase.wheel.id });
  return state;
}
