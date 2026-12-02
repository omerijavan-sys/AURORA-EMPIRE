import { DARES_CHILL, DARES_EXTREME, DARES_SPICY } from "./content/dares";
import { TRUTHS_CHILL, TRUTHS_EXTREME, TRUTHS_SPICY } from "./content/truths";
import type { Random } from "./spin";
import type { Card, Kind, Level, Unlocks } from "./types";

const PILES: Record<Kind, Record<Level, string[]>> = {
  truth: { chill: TRUTHS_CHILL, spicy: TRUTHS_SPICY, extreme: TRUTHS_EXTREME },
  dare: { chill: DARES_CHILL, spicy: DARES_SPICY, extreme: DARES_EXTREME },
};

/** A short number made from the words, so a card keeps its id when the piles are edited. */
export function textId(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

export function pile(kind: Kind, level: Level): Card[] {
  return PILES[kind][level].map((text) => ({ id: `${kind[0]}${level[0]}-${textId(text)}`, kind, level, text }));
}

export const LEVELS: { id: Level; name: string; line: string }[] = [
  { id: "chill", name: "Chill", line: "Easy laughs" },
  { id: "spicy", name: "Spicy", line: "Crushes, Status, secrets" },
  { id: "extreme", name: "Extreme", line: "Only for the brave" },
];

/** What a level still needs before it opens, or null when it is open. */
export function lockReason(level: Level, unlocks: Unlocks): string | null {
  if (level === "spicy" && unlocks.shares < 1) return "Share the game once";
  if (level === "extreme" && unlocks.joined < 3) return `Needs 3 friends in your room (${Math.min(unlocks.joined, 3)}/3)`;
  return null;
}

/** A card nobody has had yet tonight. When a pile runs out it starts again. Reported cards never come back. */
export function drawCard(kind: Kind, level: Level, used: string[], hidden: string[], random: Random): Card {
  const allowed = pile(kind, level).filter((c) => !hidden.includes(c.id));
  const all = allowed.length ? allowed : pile(kind, level);
  const seen = new Set(used);
  const fresh = all.filter((c) => !seen.has(c.id));
  const from = fresh.length ? fresh : all.filter((c) => c.id !== used[used.length - 1]);
  return from[Math.floor(random() * from.length)] ?? all[0];
}

/** Seconds a dare asks for, when it names a length of time. */
export function timerFor(text: string): number | null {
  if (/\b(one|1)[- ]minute\b|\bfull minute\b/i.test(text)) return 60;
  const found = text.match(/(\d{2})[- ]?(?:seconds?|sec\b)/i);
  const seconds = found ? Number(found[1]) : null;
  return seconds && seconds >= 10 && seconds <= 90 ? seconds : null;
}
