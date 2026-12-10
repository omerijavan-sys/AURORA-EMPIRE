import assert from "node:assert/strict";
import { test } from "node:test";
import { formatSlot, generateSlots, isValidSlot } from "../lib/slots.ts";

const cfg = { durationMin: 30, days: [1], startHour: 9, endHour: 11, tzOffsetMin: 180, leadHours: 0, horizonDays: 7 };
// Sunday 2026-12-13 12:00 Nairobi (09:00 UTC)
const now = Date.UTC(2026, 11, 13, 9, 0);

test("slots follow the creator's local hours", () => {
  const days = generateSlots(cfg, now);
  assert.equal(days.length, 1);
  assert.equal(days[0].label, "Mon 14");
  assert.deepEqual(days[0].slots.map((s) => formatSlot(s, 180)), ["Mon 14 Dec, 09:00", "Mon 14 Dec, 09:30", "Mon 14 Dec, 10:00", "Mon 14 Dec, 10:30"]);
  assert.equal(new Date(days[0].slots[0]).toISOString(), "2026-12-14T06:00:00.000Z");
});

test("taken and past slots are hidden; odd times are invalid", () => {
  const first = generateSlots(cfg, now)[0].slots[0];
  assert.equal(generateSlots(cfg, now, [first])[0].slots.includes(first), false);
  assert.equal(isValidSlot(cfg, first, now), true);
  assert.equal(isValidSlot(cfg, first + 60_000, now), false);
  assert.equal(isValidSlot(cfg, first, first + 1), false);
});
