export type Level = "chill" | "spicy" | "extreme";
export type Kind = "truth" | "dare";
export type Choice = "pass" | "fail";

export interface Card {
  id: string;
  kind: Kind;
  level: Level;
  text: string;
}

export interface Player {
  id: string;
  name: string;
  /** Position in the colour list. */
  colour: number;
  /** True when this player joined from their own phone. */
  remote?: boolean;
}

export interface Tally {
  truths: number;
  dares: number;
  passed: number;
  failed: number;
  refused: number;
  skipped: number;
  proofs: number;
  points: number;
}

/** Everything needed to play the same spin on every phone. Angles are in degrees, clockwise from the top. */
export interface Spin {
  id: number;
  from: number;
  to: number;
  /** Milliseconds. */
  duration: number;
  winnerId: string;
}

export interface WheelSpin {
  id: number;
  /** Indexes into PUNISHMENTS, in the order they sit on the wheel. */
  slices: number[];
  /** Index into slices. */
  winner: number;
  from: number;
  to: number;
  duration: number;
}

export type Outcome = "passed" | "failed" | "refused" | "skipped";

export type Phase =
  | { name: "ready" }
  | { name: "spinning"; spin: Spin }
  | { name: "choose"; playerId: string }
  | { name: "card"; playerId: string; card: Card }
  | { name: "vote"; playerId: string; card: Card; votes: Record<string, Choice> }
  | { name: "wheel"; playerId: string; reason: "failed" | "refused"; wheel: WheelSpin | null; landed: boolean }
  | { name: "result"; playerId: string; outcome: Outcome; points: number; punishment: number | null };

export interface GameState {
  players: Player[];
  tallies: Record<string, Tally>;
  phase: Phase;
  /** Where the bottle's neck points between spins. */
  bottle: number;
  lastWinnerId: string | null;
  /** Cards already shown, so none repeats until a pile runs out. */
  used: string[];
  turns: number;
  /** Raised for every spin and wheel so each one has its own number. */
  counter: number;
}

export interface Unlocks {
  /** Times the host has shared the game. */
  shares: number;
  /** The most friends ever joined in one room. */
  joined: number;
}
