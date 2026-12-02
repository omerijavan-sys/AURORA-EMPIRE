import assert from "node:assert/strict";
import test from "node:test";
import { DAILY_DARES } from "../lib/content/daily";
import { DARES_CHILL, DARES_EXTREME, DARES_SPICY } from "../lib/content/dares";
import { PUNISHMENTS } from "../lib/content/punishments";
import { TRUTHS_CHILL, TRUTHS_EXTREME, TRUTHS_SPICY } from "../lib/content/truths";
import { pile } from "../lib/cards";
import { countdown, didDrop, dropAt, liveRun, noStreak, reminderFile } from "../lib/drop";
import { checkName, isRude } from "../lib/filter";

const truths = [...TRUTHS_CHILL, ...TRUTHS_SPICY, ...TRUTHS_EXTREME];
const dares = [...DARES_CHILL, ...DARES_SPICY, ...DARES_EXTREME];
const all = [...truths, ...dares, ...DAILY_DARES, ...PUNISHMENTS.flatMap((p) => [p.full, p.swap ?? ""])].filter(Boolean);

test("there are at least 200 truths and 200 dares, none repeated", () => {
  assert.ok(truths.length >= 200, `${truths.length} truths`);
  assert.ok(dares.length >= 200, `${dares.length} dares`);
  const flat = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
  assert.equal(new Set(truths.map(flat)).size, truths.length);
  assert.equal(new Set(dares.map(flat)).size, dares.length);
  const ids = (["truth", "dare"] as const).flatMap((k) => (["chill", "spicy", "extreme"] as const).flatMap((l) => pile(k, l).map((c) => c.id)));
  assert.equal(new Set(ids).size, ids.length);
});

test("cards fit on the screen and on the video", () => {
  for (const text of [...truths, ...dares, ...DAILY_DARES]) assert.ok(text.length >= 10 && text.length <= 140, `${text.length}: ${text}`);
});

test("no card is about drink, drugs, danger, hurting people or anything sexual", () => {
  const banned = /\b(beer|pombe|vodka|wine|whisk(e)?y|alcohol|drunk|liquor|chang'?aa|busaa|miraa|muguka|bhang|weed|shisha|vape|cigarette|smoke|smoking|pills?|drugs?|knife|matchbox|matchstick|lighter|petrol|roof|highway|traffic|naked|nude|undress|strip|sex|sexy|kiss|lap|slap|punch|steal|shoplift|password|PIN|ID number)\b/i;
  const found = all.filter((t) => banned.test(t));
  assert.deepEqual(found, []);
});

test("every card passes the word filter", () => {
  assert.deepEqual(all.filter((t) => isRude(t)), []);
});

test("names are tidied, rude ones and phone numbers refused, Kenyan names allowed", () => {
  for (const name of ["Brian", "Shitanda", "Mboroki", "Mavis", "Wanjiku", "Ng'ang'a", "Atieno", "Kuria", "Dickson", "Hancock", "Essex", "José", "Mo", "Njeri K"]) {
    assert.deepEqual(checkName(name), { ok: true, name }, name);
  }
  for (const name of ["fuck", "F u c k", "fuuuck", "sh1t", "b!tch", "0712345678", "", "   ", "!!!", "msenge", "Kuma"]) {
    assert.equal(checkName(name).ok, false, name);
  }
  assert.equal(checkName("brian", ["Brian"]).ok, false);
  assert.deepEqual(checkName("  <b>Jay</b>  "), { ok: true, name: "bJay/b" });
  assert.equal((checkName("A".repeat(40)) as { name: string }).name.length, 14);
});

test("the daily drop changes at 7pm Nairobi time", () => {
  const before = Date.parse("2026-12-01T18:59:59+03:00");
  const after = Date.parse("2026-12-01T19:00:00+03:00");
  assert.equal(dropAt(after).day, dropAt(before).day + 1);
  assert.equal(dropAt(before).endsAt, after);
  assert.notEqual(dropAt(after).text, dropAt(before).text);
  assert.deepEqual(countdown(dropAt(before).endsAt - before), { hours: "00", minutes: "00", seconds: "01" });
  assert.deepEqual(countdown(dropAt(after).endsAt - after), { hours: "24", minutes: "00", seconds: "00" });
});

test("streaks grow day by day and break after a missed day", () => {
  let streak = didDrop(noStreak, 100);
  assert.equal(didDrop(streak, 100), streak);
  streak = didDrop(streak, 101);
  assert.deepEqual([streak.run, streak.best, streak.total], [2, 2, 2]);
  assert.equal(liveRun(streak, 102), 2);
  assert.equal(liveRun(streak, 103), 0);
  streak = didDrop(streak, 104);
  assert.deepEqual([streak.run, streak.best, streak.total], [1, 2, 3]);
});

test("the reminder rings daily at 16:00 UTC", () => {
  const file = reminderFile("https://example.test/", Date.parse("2026-12-01T10:00:00Z"));
  assert.match(file, /DTSTART:20261201T160000Z/);
  assert.match(file, /RRULE:FREQ=DAILY/);
});
