import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPath, comparePaths, langOf } from "../src/lib/project/paths.ts";
import { MAX_SNAPSHOT_BYTES, SANDBOX_ID, newSandboxId, parseSnapshot, snapshotBytes, snapshotOf } from "../src/lib/project/snapshot.ts";
import { decodeHash, encodeHash, snapshotFromHash } from "../src/lib/share/hash.ts";
import { ALL_TEMPLATES, TEMPLATES } from "../src/lib/templates/index.ts";

test("cleanPath accepts normal paths and rejects traversal and junk", () => {
  assert.equal(cleanPath("./src//App.jsx"), "src/App.jsx");
  assert.equal(cleanPath("components\\Card.tsx"), "components/Card.tsx");
  for (const bad of ["../x.js", "a/../../b", "", "/", ".hidden", "a/<b>.js", "a/b/c/d/e/f.js", "x".repeat(100)]) {
    assert.equal(cleanPath(bad), null, bad);
  }
});

test("langOf and comparePaths", () => {
  assert.equal(langOf("a/b.tsx"), "tsx");
  assert.equal(langOf("main.py"), "python");
  assert.deepEqual(["z.js", "src/a.js", "a.js", "src/sub/b.js"].sort(comparePaths), ["src/sub/b.js", "src/a.js", "a.js", "z.js"]);
});

test("every template is a valid snapshot under the 16 KB cap and has its open file", () => {
  assert.equal(TEMPLATES.length, 4);
  for (const t of ALL_TEMPLATES) {
    const s = parseSnapshot(snapshotOf({ title: t.name, runtime: t.runtime, files: t.files }));
    assert.ok(snapshotBytes(s) <= MAX_SNAPSHOT_BYTES, `${t.id} is ${snapshotBytes(s)} bytes`);
    assert.ok(t.files.some((f) => f.path === t.open), t.id);
  }
});

test("parseSnapshot rejects bad shapes", () => {
  const ok = snapshotOf({ title: "x", runtime: "web", files: [{ path: "index.html", content: "<p>hi</p>" }] });
  assert.doesNotThrow(() => parseSnapshot(ok));
  assert.throws(() => parseSnapshot({ ...ok, runtime: "ruby" }), /runtime/);
  assert.throws(() => parseSnapshot({ ...ok, format: "other" }), /Not a CodeForge/);
  assert.throws(() => parseSnapshot({ ...ok, files: [] }), /at least one/);
  assert.throws(() => parseSnapshot({ ...ok, files: [{ path: "../etc/passwd", content: "" }] }), /Bad file path/);
  assert.throws(() => parseSnapshot({ ...ok, files: [{ path: "a.js", content: 1 }] }), /Bad file/);
  assert.throws(() => parseSnapshot({ ...ok, files: [ok.files[0], ok.files[0]] }), /Duplicate/);
  assert.throws(() => parseSnapshot({ ...ok, files: Array.from({ length: 41 }, (_, i) => ({ path: `f${i}.js`, content: "" })) }), /At most/);
  assert.equal(parseSnapshot({ ...ok, title: "  " }).title, "Untitled");
  assert.equal(parseSnapshot({ ...ok, title: "t".repeat(200) }).title.length, 80);
});

test("sandbox ids are 8 unambiguous characters", () => {
  const ids = new Set(Array.from({ length: 2000 }, newSandboxId));
  assert.equal(ids.size, 2000);
  for (const id of ids) assert.match(id, SANDBOX_ID);
  assert.doesNotMatch("abcdefg0", SANDBOX_ID);
  assert.doesNotMatch("abcdefgl", SANDBOX_ID);
});

test("hash links round-trip and reject damage", () => {
  const s = snapshotOf({ title: "Game", runtime: "web", files: TEMPLATES[1].files });
  const enc = encodeHash(s);
  assert.ok(enc.length < snapshotBytes(s), "compressed");
  assert.deepEqual(decodeHash(enc), s);
  assert.deepEqual(snapshotFromHash(`#c=${enc}`), s);
  assert.equal(snapshotFromHash("#other"), null);
  assert.throws(() => decodeHash("not-lz!!"));
});
