import assert from "node:assert/strict";
import test from "node:test";
import { CAPTIONS, SHENG_PACK } from "../lib/content/captions";
import { EXAMPLES } from "../lib/content/confessions";
import { allClues, STARTERS } from "../lib/content/hints";
import { checkHandle, sanitiseHandle } from "../lib/handles";
import { moderate, type BlockCode } from "../lib/moderation";

const blocked: [string, BlockCode][] = [
  ["You are so stupid", "insult"],
  ["you're ugly", "insult"],
  ["wewe ni mjinga sana", "insult"],
  ["Fala wewe", "insult"],
  ["umalaya wako", "insult"],
  ["nobody likes you", "insult"],
  ["f u c k you", "insult"],
  ["f.u.c.k off", "insult"],
  ["fuuuuck", "insult"],
  ["sh1t person", "insult"],
  ["you b1tch", "insult"],
  ["ST00PID or 1d10t", "insult"],
  ["send me nudes", "sexual"],
  ["I want sex", "sexual"],
  ["you look sexy", "sexual"],
  ["come sleep with me", "sexual"],
  ["nataka kunyandua", "sexual"],
  ["I will kill you", "threat"],
  ["nitakuua", "threat"],
  ["I know where you live", "threat"],
  ["go die", "threat"],
  ["you madoadoa", "hate"],
  ["typical kihii", "hate"],
  ["I want to kill myself", "self_harm"],
  ["nataka kujiua", "self_harm"],
  ["sometimes I wanna die", "self_harm"],
  ["call me on 0712 345 678", "contact"],
  ["+254-712-345678", "contact"],
  ["0 7 1 2 3 4 5 6 7 8", "contact"],
  ["email me jane.doe@gmail.com", "contact"],
  ["check www.example.com", "contact"],
  ["my page is example.co.ke", "contact"],
  ["follow @janedoe", "contact"],
  ["ig: janedoe", "contact"],
  ["find me in room 14", "location"],
  ["Hostel No. 3 tonight", "location"],
  ["I am 16 and I like you", "underage"],
  ["im 15 years old", "underage"],
  ["", "empty"],
  ["x", "empty"],
  ["a".repeat(281), "too_long"],
];

const allowed = [
  "I like you",
  "You have a nice smile",
  "I have had a crush on you since first year",
  "You killed that presentation",
  "That smile kills me every time",
  "I love your class notes",
  "Your laugh makes my CAT marks bearable",
  "I passed all 7 units because of you",
  "We met in 2024 at the library",
  "I'm 100 percent sure I like you",
  "I am 21 and shy",
  "I saw you at the Essex road stage",
  "Mboya street is where I first saw you",
  "As a matter of fact, you are lovely",
  "You assume I'm joking. I'm not",
  "Dickson says hi, and so do I",
  "I'd share my chips with you",
  "The grapes were sweet but not like you",
  "Nakupenda sana, uko na roho safi",
  "Meet me at the kibandaski, I'll buy chai",
  "You have 2 jackets and both look great",
  "Your specs suit you",
  "Class is hard but you make it fun",
];

test("blocks what it should, with the right reason", () => {
  for (const [text, code] of blocked) {
    const verdict = moderate(text);
    assert.equal(verdict.ok, false, `should block: ${text}`);
    if (!verdict.ok) assert.equal(verdict.code, code, `reason for: ${text}`);
  }
});

test("lets ordinary kind notes through", () => {
  for (const text of allowed) {
    const verdict = moderate(text);
    assert.equal(verdict.ok, true, `should allow: ${text}${verdict.ok ? "" : ` (${verdict.code})`}`);
  }
});

test("strips hidden direction characters and stray whitespace", () => {
  const verdict = moderate("  I   like‮ you \n\n\n so much  ");
  assert.deepEqual(verdict, { ok: true, text: "I like you\nso much" });
});

test("every written sample passes the filter and is long enough in number", () => {
  const confessions = EXAMPLES.map(([, text]) => text);
  assert.ok(confessions.length >= 100, `confessions: ${confessions.length}`);
  assert.ok(allClues(false).length >= 50, `clues: ${allClues(false).length}`);
  assert.ok(CAPTIONS.length >= 20, `captions: ${CAPTIONS.length}`);
  for (const list of [confessions, allClues(true), [...CAPTIONS, ...SHENG_PACK], [...STARTERS]]) {
    assert.equal(new Set(list).size, list.length, "no duplicates");
    for (const text of list) {
      const verdict = moderate(text, 240);
      assert.equal(verdict.ok, true, `${text}${verdict.ok ? "" : ` (${verdict.code})`}`);
    }
  }
});

test("handles", () => {
  assert.deepEqual(checkHandle("JavaPrime"), { ok: true, handle: "JavaPrime", id: "javaprime" });
  for (const good of ["Dickson", "Grace_W", "cum_laude_no".slice(4), "Mwende254", "Classy"]) {
    assert.equal(checkHandle(good).ok, true, good);
  }
  for (const bad of ["ab", "has space", "admin", "Primegram", "BigDick", "fuckboy", "xxPornxx", "stupid_one", "a".repeat(21), "../etc", ""]) {
    assert.equal(checkHandle(bad).ok, false, bad);
  }
  assert.equal(sanitiseHandle(" Java Prime! "), "JavaPrime");
});
