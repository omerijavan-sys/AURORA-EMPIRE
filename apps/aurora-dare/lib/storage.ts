// Everything Aurora Dare keeps stays on this phone. Storage can be missing (private windows) or full,
// so nothing here ever throws and the game works without it.

import { newGame, settle } from "./game";
import { noStreak, type Streak } from "./drop";
import type { AllTime } from "./stats";
import type { Card, GameState, Unlocks } from "./types";

export interface Report {
  card: Card;
  why: string;
  at: number;
}

export interface Saved {
  game: GameState;
  unlocks: Unlocks;
  alltime: AllTime;
  streak: Streak;
  reports: Report[];
  /** The 16+ promise has been accepted. */
  adult: boolean;
  sound: boolean;
  /** The last name used to join a room. */
  myName: string;
}

export const freshSaved = (): Saved => ({
  game: newGame(), unlocks: { shares: 0, joined: 0 }, alltime: {}, streak: noStreak, reports: [], adult: false, sound: true, myName: "",
});

const PREFIX = "aurora-dare:v1:";

function read<K extends keyof Saved>(key: K, otherwise: Saved[K]): Saved[K] {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return otherwise;
    const value = JSON.parse(raw) as Saved[K];
    const sameShape = typeof value === typeof otherwise && Array.isArray(value) === Array.isArray(otherwise) && value !== null;
    return sameShape ? value : otherwise;
  } catch {
    return otherwise;
  }
}

export function write<K extends keyof Saved>(key: K, value: Saved[K]): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Full or blocked: the game goes on, it just won't be remembered.
  }
}

export function load(): Saved {
  const fresh = freshSaved();
  const saved = Object.fromEntries(
    (Object.keys(fresh) as (keyof Saved)[]).map((key) => [key, read(key, fresh[key])]),
  ) as unknown as Saved;
  const game = saved.game;
  // A saved game from a broken or older version is dropped, not trusted.
  const usable = Array.isArray(game?.players) && Array.isArray(game?.used) && typeof game?.phase?.name === "string" && !!game?.tallies;
  saved.game = usable ? settle({ ...game, players: game.players.map((p) => ({ ...p, remote: false })) }) : newGame();
  return saved;
}
