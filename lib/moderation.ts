/**
 * The safety filter. It runs on the server for every note, name, wall post and handle.
 *
 * It is a word and pattern filter: it stops the common cases, not every possible one.
 * Report, block and human review exist for what gets through.
 */

export type BlockCode =
  | "empty"
  | "too_long"
  | "self_harm"
  | "threat"
  | "hate"
  | "sexual"
  | "insult"
  | "underage"
  | "contact"
  | "location";

export type Verdict = { ok: true; text: string } | { ok: false; code: BlockCode; message: string };

export const MESSAGES: Record<BlockCode, string> = {
  empty: "Write something first.",
  too_long: "That's too long. Keep it short and sweet.",
  self_harm:
    "It sounds like you might be going through something heavy. This note was not sent. You deserve real support: please talk to someone you trust, or see the help numbers on the Safety page.",
  threat: "That reads like a threat, so it can't be sent.",
  hate: "Hate and tribal insults are not allowed here.",
  sexual: "No sexual content. Keep it sweet.",
  insult: "No insults. Say something kind.",
  underage: "Aurora Crush is only for people aged 18 and over.",
  contact: "Leave out phone numbers, emails, links and social handles.",
  location: "Leave out room, house and plot numbers. Town is enough.",
};

/** Single words. Each is matched as a whole word, allowing stretched letters ("stuuupid"). */
const WORDS: Record<"hate" | "sexual" | "insult" | "threat" | "self_harm", string[]> = {
  self_harm: ["suicide", "suicidal", "kujiua", "nijiue", "unajiua"],
  threat: ["rape", "raping", "rapist", "nitakuua", "tutakuua", "nitakuchinja", "nitakupiga", "utakufa", "kys"],
  hate: [
    "nigger", "nigga", "faggot", "fag", "chinku", "madoadoa", "kwekwe", "kihii", "msenge", "wasenge", "shoga", "mashoga",
  ],
  sexual: [
    "sex", "sexy", "sexual", "sext", "nude", "nudes", "naked", "porn", "porno", "boob", "boobs", "tits", "titties",
    "nipple", "nipples", "dick", "cock", "penis", "pussy", "vagina", "clit", "horny", "orgasm", "blowjob", "anal",
    "cum", "cumming", "masturbate", "hookup", "ngono", "tombana", "kutombana", "tomba", "kutomba", "nitakutomba",
    "kunitomba", "mboro", "kuma", "nyandua", "kunyandua", "dinya", "kudinya", "mbupu", "matiti",
  ],
  insult: [
    "idiot", "idiots", "stupid", "dumb", "moron", "loser", "losers", "ugly", "fat", "fatty", "fatso", "trash",
    "worthless", "useless", "pathetic", "retard", "retarded", "bitch", "bitches", "slut", "sluts", "whore", "whores",
    "hoe", "hoes", "thot", "skank", "bastard", "asshole", "ass", "dumbass", "jerk", "shit", "shitty", "fuck",
    "fucked", "fucker", "fucking", "motherfucker", "wtf", "stfu", "cunt", "wanker", "mjinga", "wajinga", "pumbavu",
    "mpumbavu", "wapumbavu", "shenzi", "mshenzi", "washenzi", "malaya", "umalaya", "kumbafu", "kumbaff", "fala",
    "mafala", "boya", "maboya", "mbwa", "umbwa", "ngombe", "takataka", "mwehu", "ghasia", "mavi", "mkundu", "matako",
  ],
};

/** Phrases, matched on the cleaned text. */
const PHRASES: Record<"hate" | "sexual" | "insult" | "threat" | "self_harm", RegExp[]> = {
  self_harm: [
    /\bkill (my ?self|myself)\b/, /\bend (my|this) life\b/, /\b(want|wanna|going|gonna|ready) (to )?die\b/,
    /\bhurt(ing)? my ?self\b/, /\bself ?harm/, /\bnataka (kufa|kujiua)\b/, /\bbetter off (dead|without me)\b/,
  ],
  threat: [
    /\bkill (you|u|him|her|them)\b/, /\b(i ?ll|i will|ill|gonna|going to) (kill|beat|hurt|stab|shoot|slap|finish) ?(you|u)?\b/,
    /\bbeat (you|u) up\b/, /\b(stab|shoot|strangle|poison) (you|u)\b/, /\bacid\b.*\b(face|you|u)\b/,
    /\bi know where you (live|stay|sleep)\b/, /\bwatch(ing)? you sleep\b/, /\b(i|ill|i will) follow(ed|ing)? you home\b/,
    /\byou (should|deserve to) die\b/, /\b(go|just) die\b/, /\bhope you die\b/,
  ],
  hate: [],
  sexual: [
    /\bsleep with (me|you|u)\b/, /\b(you|u|me) in (my )?bed\b/, /\bmake love\b/, /\bhook(ed|ing)? up\b/,
    /\bbody count\b/, /\bsmash (you|u|that ass)\b/, /\bsend (me )?(pics?|photos?) of your body\b/,
  ],
  insult: [
    /\bnobody (likes|loves|wants) (you|u)\b/, /\bno one (likes|loves|wants) (you|u)\b/,
    /\b(you|u) (smell|stink)( bad)?$/, /\bkichwa maji\b/, /\bng ombe\b/,
  ],
};

/** Order matters: the most serious reason wins. */
const ORDER = ["self_harm", "threat", "hate", "sexual", "insult"] as const;

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

/** Lower-cased text with accents, look-alike characters and spaced-out letters undone. */
export function clean(input: string): string {
  const base = input
    .normalize("NFKD")
    .replace(/[̀-ͯ​-‏﻿]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "");
  // Swap look-alikes only inside a word that also has letters, so "2020" stays a number.
  const unleeted = base.replace(/[a-z0-9@$]+/g, (word) =>
    /[a-z]/.test(word) ? word.replace(/[013457@$]/g, (c) => LEET[c] ?? c) : word,
  );
  return unleeted
    .replace(/(?<![a-z])(?:[a-z][\s.\-_*]+){2,}[a-z](?![a-z])/g, (run) => run.replace(/[^a-z]/g, ""))
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stretched(word: string): string {
  return word.split("").map((letter) => `${letter}+`).join("");
}

const WORD_PATTERNS = ORDER.map((code) => ({
  code,
  pattern: new RegExp(`\\b(?:${WORDS[code].map(stretched).join("|")})\\b`),
}));

const CONTACT_PATTERNS: RegExp[] = [
  /(?:\+?\d[\s\-.()/]*){7,}/, // phone numbers, however they are spaced
  /[a-z0-9._%+-]+\s*(@|\(at\))\s*[a-z0-9-]+\s*(\.|\(dot\))\s*[a-z]{2,}/i, // email
  /\b(https?:\/\/|www\.)\S+/i,
  /\b[a-z0-9-]+\.(com|net|org|co\.ke|ke|me|io|app|ly|gg)\b/i,
  /(^|\s)@[a-z0-9_.]{2,}/i, // @handle
  /\b(ig|insta|instagram|snap|snapchat|tiktok|telegram|tg|twitter)\s*(is|[:=\-])\s*\S+/i,
];

const LOCATION_PATTERNS: RegExp[] = [
  /\b(room|rm|hostel|house|hse|plot|apartment|apt|flat|block|door)\s*(no\.?|number|#)?\s*[a-z]?\d+[a-z]?\b/i,
];

const UNDERAGE_PATTERNS: RegExp[] = [
  /\b(i ?am|im) (only |just )?(1[0-7])( years?( old)?| yrs?( old)?)?( now)?$/,
  /\b(i ?am|im) (only |just )?(1[0-7]) (years? old|yrs? old|and)\b/,
  /\bniko na miaka (kumi|1[0-7])\b/,
];

function reject(code: BlockCode): Verdict {
  return { ok: false, code, message: MESSAGES[code] };
}

/** Collapses stray whitespace and control characters, keeping at most single line breaks. */
export function tidy(input: string): string {
  return input
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F‪-‮⁦-⁩]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n[\s]*/g, "\n")
    .trim();
}

export function moderate(input: unknown, maxLength = 280): Verdict {
  if (typeof input !== "string") return reject("empty");
  const text = tidy(input);
  if (text.length < 2) return reject("empty");
  if (text.length > maxLength) return reject("too_long");

  const cleaned = clean(text);
  for (const { code, pattern } of WORD_PATTERNS) {
    if (pattern.test(cleaned) || PHRASES[code].some((p) => p.test(cleaned))) return reject(code);
  }
  if (UNDERAGE_PATTERNS.some((p) => p.test(cleaned))) return reject("underage");
  if (CONTACT_PATTERNS.some((p) => p.test(text))) return reject("contact");
  if (LOCATION_PATTERNS.some((p) => p.test(text))) return reject("location");
  return { ok: true, text };
}
