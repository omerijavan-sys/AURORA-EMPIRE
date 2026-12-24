import { test } from "node:test";
import assert from "node:assert/strict";
import { inFolder } from "../src/lib/folders.ts";

test("chat folders filter by unread and kind", () => {
  const group = { is_group: true, unread: 0 };
  const direct = { is_group: false, unread: 2 };
  assert.deepEqual([inFolder("all", group), inFolder("unread", group), inFolder("groups", group), inFolder("people", group)], [true, false, true, false]);
  assert.deepEqual([inFolder("unread", direct), inFolder("groups", direct), inFolder("people", direct)], [true, false, true]);
});
