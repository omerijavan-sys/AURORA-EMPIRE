// Aurora Workspace 3.8: slash commands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILTINS, customCommands, fill, helpText, parse, suggest } from "../src/workspace/commands.ts";

const files = new Map([
  ["index.html", "<p>hi</p>"],
  [".aurora/commands/release-notes.md", "# Write release notes\nWrite release notes for $ARGUMENTS in a friendly tone."],
  [".aurora/commands/tidy.md", "Tidy the CSS."],
  [".aurora/commands/plan.md", "a custom plan can't hide the built-in one"],
  [".aurora/commands/bad name.md", "ignored"],
  [".aurora/commands/sub/deep.md", "ignored"],
]);

test("built-in commands with what's typed after them", () => {
  assert.deepEqual(parse("/plan add a login page", files), { kind: "builtin", name: "plan", args: "add a login page" });
  assert.deepEqual(parse("/PLAN", files), { kind: "builtin", name: "plan", args: "" });
  assert.deepEqual(parse("  /mode auto ", files), { kind: "builtin", name: "mode", args: "auto" });
  assert.deepEqual(parse("/review\nfocus on app.js", files), { kind: "builtin", name: "review", args: "focus on app.js" });
});

test("the project's own commands from .aurora/commands/", () => {
  assert.deepEqual(customCommands(files).map((c) => [c.name, c.about]), [["release-notes", "Write release notes"], ["tidy", "Tidy the CSS."]]);
  assert.deepEqual(parse("/release-notes v2.1", files), { kind: "custom", name: "release-notes", prompt: "# Write release notes\nWrite release notes for v2.1 in a friendly tone." });
  assert.deepEqual(parse("/tidy only the header", files), { kind: "custom", name: "tidy", prompt: "Tidy the CSS.\n\nonly the header" });
  assert.deepEqual(parse("/plan", files)?.kind, "builtin", "a built-in can't be replaced");
});

test("not a command: ordinary text and paths are sent as they are; unknown names are caught", () => {
  assert.equal(parse("fix /src/app.ts please", files), null);
  assert.equal(parse("/src/app.ts", files), null);
  assert.equal(parse("/", files), null);
  assert.deepEqual(parse("/deploy now", files), { kind: "unknown", name: "deploy" });
});

test("suggestions while typing the name, built-ins first", () => {
  const all = [...BUILTINS, ...customCommands(files)];
  assert.deepEqual(suggest("/", all).length, 12);
  assert.deepEqual(suggest("/re", all).map((c) => c.name), ["review", "release-notes"]);
  assert.deepEqual(suggest("/review x", all), [], "not once arguments start");
  assert.deepEqual(suggest("hello", all), []);
});

test("$ARGUMENTS and help", () => {
  assert.equal(fill("Do $ARGUMENTS and $ARGUMENTS", "x"), "Do x and x");
  assert.equal(fill("  Just this.\n", ""), "Just this.");
  assert.match(helpText([]), /\/plan \[task\]: Plan mode/);
  assert.match(helpText([]), /\.aurora\/commands\/release-notes\.md/);
  assert.match(helpText(customCommands(files)), /\/release-notes: Write release notes/);
});
