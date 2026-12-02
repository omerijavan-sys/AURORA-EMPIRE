// Keeps rude words out of player names and anything else people type. English, Swahili and Sheng.

const BANNED = [
  // English
  "fuck", "shit", "bitch", "cunt", "dick", "pussy", "cock", "whore", "slut", "bastard", "asshole",
  "nigger", "nigga", "faggot", "retard", "rape", "rapist", "porn", "sex", "boob", "penis", "vagina",
  "nude", "horny", "wank", "jerkoff", "dildo", "pedo", "kys",
  // Swahili and Sheng
  "matako", "mkundu", "kuma", "kumamako", "mboro", "mavi", "malaya", "msenge", "shoga", "firwa",
  "tombana", "kutomba", "nyege", "mbwakoko", "umbwa", "pumbavu", "mjinga", "fala", "ngombe",
  // Drugs and drink
  "weed", "bhang", "cocaine", "heroin",
];

/** Words that are only rude on their own, so names that merely contain them are left alone. */
// Several of these sit inside real Kenyan names (Shitanda, Mboroki, Mavis), so they only count alone.
const WHOLE_WORD_ONLY = new Set([
  "sex", "kuma", "cock", "dick", "fala", "weed", "nude", "rape", "kys", "pedo", "boob", "umbwa", "shoga",
  "shit", "mavi", "mboro", "matako", "malaya", "ngombe", "wank", "heroin", "mjinga",
]);

const LOOKALIKE: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b",
  "@": "a", "$": "s", "!": "i", "|": "i", "*": "",
};

/** Lower case, accents removed, digits that pose as letters swapped back. */
function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[0134578@$!|*]/g, (c) => LOOKALIKE[c] ?? c);
}

const squash = (word: string) => word.replace(/(.)\1+/g, "$1");

/** True when the text holds a banned word, even stretched out (fuuuck) or spaced out (f u c k). */
export function isRude(text: string): boolean {
  const clean = normalise(text);
  const words = clean.split(/[^a-z]+/).filter(Boolean);
  // Letters typed one by one with gaps are joined back up.
  const spelled = words.length > 2 && words.every((w) => w.length === 1) ? words.join("") : "";
  const candidates = spelled ? [...words, spelled] : words;
  return BANNED.some((bad) =>
    candidates.some((word) => {
      if (word === bad) return true;
      const flat = squash(word);
      // Stretched words only count when something was really stretched, so "as" never matches "ass".
      if (/(.)\1\1/.test(word) && flat === squash(bad)) return true;
      return !WHOLE_WORD_ONLY.has(bad) && word.includes(bad);
    }),
  );
}

export const NAME_LIMIT = 14;

export type NameCheck = { ok: true; name: string } | { ok: false; why: string };

/** A player's name, tidied, or why it can't be used. Phone numbers are refused so nobody's number is shown. */
export function checkName(raw: string, taken: string[] = []): NameCheck {
  const name = raw.replace(/[\p{Cc}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, NAME_LIMIT).trim();
  if (!name) return { ok: false, why: "Type a name first." };
  if (!/[\p{L}\p{N}]/u.test(name)) return { ok: false, why: "Use at least one letter." };
  if ((name.match(/\d/g)?.length ?? 0) >= 6) return { ok: false, why: "No phone numbers, just a name." };
  if (isRude(name)) return { ok: false, why: "Keep it clean. Try another name." };
  if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) return { ok: false, why: `${name} is already in.` };
  return { ok: true, name };
}
