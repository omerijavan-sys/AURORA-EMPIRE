/**
 * The daily drop. One real feature unlocks every evening at 8pm East Africa Time.
 * Kenya has no daylight saving, so 8pm EAT is always 17:00 UTC.
 */
export type DropId =
  | "views" | "matatu" | "guess" | "loved" | "letter" | "captions" | "reply" | "storm"
  | "neon" | "about" | "clues" | "report" | "midnight" | "crown";

export interface Drop {
  id: DropId;
  title: string;
  detail: string;
  /** Where to try it. */
  href: string;
}

export const DROPS: readonly Drop[] = [
  { id: "views", title: "See how many people opened your link", detail: "A view count appears in your inbox. It counts phones, not names.", href: "/inbox" },
  { id: "matatu", title: "Matatu Nights card", detail: "A loud new style for your Status card.", href: "/cards" },
  { id: "guess", title: "Guess board", detail: "Write down who you think sent each note. Only your phone keeps it.", href: "/inbox" },
  { id: "loved", title: "Most loved wall", detail: "Sort the wall by the notes people like most.", href: "/wall" },
  { id: "letter", title: "Love Letter card", detail: "A soft paper style for your Status card.", href: "/cards" },
  { id: "captions", title: "Sheng caption pack", detail: "Ten more captions to post with your link.", href: "/cards" },
  { id: "reply", title: "Reply on your Status", detail: "Answer an opened note with a card you can post.", href: "/inbox" },
  { id: "storm", title: "Heart storm", detail: "Opening a note now bursts into hearts.", href: "/inbox" },
  { id: "neon", title: "Neon Blue card", detail: "A sharp blue style for your Status card.", href: "/cards" },
  { id: "about", title: "\"This is about me\" wall", detail: "Sort the wall by the notes people claim as theirs.", href: "/wall" },
  { id: "clues", title: "Extra clues", detail: "Senders get twelve new clues to tease you with.", href: "/inbox" },
  { id: "report", title: "Your crush report card", detail: "A card with your real numbers so far.", href: "/cards" },
  { id: "midnight", title: "Midnight card", detail: "A quiet starry style for your Status card.", href: "/cards" },
  { id: "crown", title: "Season finale crown", detail: "The last card of Season 1.", href: "/cards" },
];

export const DEFAULT_SEASON_START = "2026-11-30";
const DAY = 86_400_000;
const DROP_HOUR_UTC = 17;

export function seasonStart(value: string | undefined = process.env.NEXT_PUBLIC_SEASON_START): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : DEFAULT_SEASON_START;
}

/** When the drop at this position (0 based) unlocks, in epoch milliseconds. */
export function dropTime(index: number, start: string = seasonStart()): number {
  return Date.parse(`${start}T00:00:00Z`) + DROP_HOUR_UTC * 3_600_000 + index * DAY;
}

export function isUnlocked(id: DropId, now: number, start: string = seasonStart()): boolean {
  const index = DROPS.findIndex((d) => d.id === id);
  return index >= 0 && now >= dropTime(index, start);
}

export function nextDrop(now: number, start: string = seasonStart()): { drop: Drop; index: number; at: number } | null {
  const index = DROPS.findIndex((_, i) => now < dropTime(i, start));
  return index < 0 ? null : { drop: DROPS[index], index, at: dropTime(index, start) };
}

export function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const days = Math.floor(total / 86_400);
  const clock = `${pad(Math.floor((total % 86_400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return days > 0 ? `${days}d ${clock}` : clock;
}
