import { emptyTally } from "./game";
import type { Player, Tally } from "./types";

export interface Row {
  name: string;
  colour: number;
  tally: Tally;
}

export const tonight = (players: Player[], tallies: Record<string, Tally>): Row[] =>
  players.map((p) => ({ name: p.name, colour: p.colour, tally: tallies[p.id] ?? emptyTally() }));

export type BoardKind = "bravest" | "coward" | "refused" | "dares";

export const BOARDS: { id: BoardKind; name: string; unit: string }[] = [
  { id: "bravest", name: "Bravest", unit: "points" },
  { id: "dares", name: "Most dares", unit: "dares done" },
  { id: "coward", name: "Coward", unit: "chicken-outs" },
  { id: "refused", name: "Refused most", unit: "refusals" },
];

const SCORE: Record<BoardKind, (t: Tally) => number> = {
  bravest: (t) => t.points,
  // Dares that were done and passed.
  dares: (t) => Math.min(t.dares, t.passed),
  coward: (t) => t.refused + t.failed + t.skipped * 0,
  refused: (t) => t.refused,
};

/** The best first, leaving out anyone with nothing to show for that board. */
export function rank(rows: Row[], board: BoardKind): (Row & { score: number })[] {
  return rows
    .map((row) => ({ ...row, score: SCORE[board](row.tally) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || b.tally.passed - a.tally.passed || a.name.localeCompare(b.name));
}

export interface Badge {
  id: "legend" | "fearless" | "drama" | "coward";
  name: string;
  how: string;
  colour: string;
}

export const BADGES: Badge[] = [
  { id: "legend", name: "Legend", how: "15 points", colour: "#FFD700" },
  { id: "fearless", name: "Fearless", how: "3 passes, never failed or refused", colour: "#00C853" },
  { id: "drama", name: "Drama King/Queen", how: "Failed twice, or recorded 3 proofs", colour: "#7C3AED" },
  { id: "coward", name: "Coward", how: "Refused twice", colour: "#FF2D55" },
];

export function badgesFor(t: Tally): Badge[] {
  const earned: Record<Badge["id"], boolean> = {
    legend: t.points >= 15,
    fearless: t.passed >= 3 && t.failed === 0 && t.refused === 0,
    drama: t.failed >= 2 || t.proofs >= 3,
    coward: t.refused >= 2,
  };
  return BADGES.filter((b) => earned[b.id]);
}

/** The all-time board of this phone, one row a name, however it was capitalised. */
export type AllTime = Record<string, Row>;

/** Adds what changed between two tallies of the same player to the all-time board. */
export function record(board: AllTime, player: Player, before: Tally, after: Tally): AllTime {
  const key = player.name.toLowerCase();
  const old = board[key]?.tally ?? emptyTally();
  const next = { ...old };
  let changed = false;
  for (const field of Object.keys(next) as (keyof Tally)[]) {
    const gain = after[field] - before[field];
    if (gain > 0) {
      next[field] += gain;
      changed = true;
    }
  }
  return changed ? { ...board, [key]: { name: player.name, colour: player.colour, tally: next } } : board;
}
