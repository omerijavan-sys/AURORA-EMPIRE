import { test } from "node:test";
import assert from "node:assert";
import { matches } from "../src/lib/search.ts";

test("every query word must start a word of the message", () => {
  assert.ok(matches("Tuko pamoja for the launch tomorrow? 🚀", "laun tom"));
  assert.ok(matches("Meet at M-Pesa, Kisii!", "kisii pesa"));
  assert.ok(!matches("Tuko pamoja", "moja"));
  assert.ok(!matches("Tuko pamoja", "tuko kesho"));
  assert.ok(!matches("anything", "  ?! "));
});
