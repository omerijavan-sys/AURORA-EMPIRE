import { test } from "node:test";
import assert from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SW } from "../src/lib/sw.ts";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
const used = new Set(
  files(new URL("../src", import.meta.url).pathname)
    .filter((f) => !f.endsWith("sw.ts"))
    .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replaceAll('\\"', '"'))),
);
const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();

test("every translated string has a Kiswahili version", () => {
  const missing = [...used].filter((k) => !(k in SW));
  assert.deepEqual(missing, []);
});

test("Kiswahili keeps every {placeholder}", () => {
  const broken = Object.entries(SW).filter(([en, sw]) => holes(en) !== holes(sw)).map(([en]) => en);
  assert.deepEqual(broken, []);
});
