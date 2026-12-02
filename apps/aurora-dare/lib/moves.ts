// The moves of a turn, with the luck added. The screen on this phone and friends in the room both come
// through here, so they follow the same rules.

import { drawCard, lockReason } from "./cards";
import { PUNISHMENTS, WHEEL_SIZE } from "./content/punishments";
import { MIN_PLAYERS } from "./game";
import { random } from "./random";
import { pickWinner, planSpin, planWheel } from "./spin";
import type { Store } from "./use-store";
import type { Kind, Level } from "./types";

const calm = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function spinBottle(store: Store): boolean {
  const { game } = store.now();
  if (game.players.length < MIN_PLAYERS) return false;
  if (game.phase.name !== "ready" && game.phase.name !== "result") return false;
  const ids = game.players.map((p) => p.id);
  const winner = pickWinner(ids, game.lastWinnerId, random);
  store.act({ type: "spin", spin: planSpin(game.counter + 1, ids, winner, game.bottle, random, calm()) });
  return true;
}

export function takeCard(store: Store, kind: Kind, level: Level): boolean {
  const { game, unlocks, reports } = store.now();
  if (game.phase.name !== "choose" || lockReason(level, unlocks)) return false;
  const card = drawCard(kind, level, game.used, reports.map((r) => r.card.id), random);
  store.act({ type: "card", card });
  return true;
}

/** Swaps the card on the table for another of the same sort, after a report. */
export function swapCard(store: Store): void {
  const { game, reports } = store.now();
  if (game.phase.name !== "card") return;
  const { kind, level } = game.phase.card;
  store.act({ type: "card", card: drawCard(kind, level, game.used, reports.map((r) => r.card.id), random) });
}

export function spinWheel(store: Store): boolean {
  const { game } = store.now();
  if (game.phase.name !== "wheel" || game.phase.wheel) return false;
  store.act({ type: "wheel", wheel: planWheel(game.counter + 1, PUNISHMENTS.length, WHEEL_SIZE, 0, random, calm()) });
  return true;
}
