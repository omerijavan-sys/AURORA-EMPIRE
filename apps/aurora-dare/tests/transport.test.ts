import assert from "node:assert/strict";
import test from "node:test";
import { openTransport, type Transport } from "../lib/room/transport";
// @ts-expect-error: a plain JavaScript test helper.
import { startMockRealtime } from "./mock-realtime.mjs";

const until = async (check: () => boolean, ms = 5000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};

test("two phones talk through the realtime service, and rooms stay separate", async () => {
  const server = await startMockRealtime();
  const service = { url: `http://127.0.0.1:${server.port}`, key: "test-key" };
  const heard: Record<string, unknown[]> = { a: [], b: [], other: [] };
  const live = new Set<string>();
  const open = (who: string, code: string): Promise<Transport> =>
    openTransport(code, { onMessage: (m) => heard[who].push(m), onLink: (l) => l === "online" && live.add(who) }, service);
  const [a, b, other] = await Promise.all([open("a", "DARE-1111"), open("b", "DARE-1111"), open("other", "DARE-2222")]);
  await until(() => live.size === 3);
  assert.equal(a.reach, "internet");
  a.send({ t: "welcome", to: "phone", playerId: "p1" });
  await until(() => heard.b.length === 1);
  assert.deepEqual(heard.b[0], { t: "welcome", to: "phone", playerId: "p1" });
  b.send({ t: "ping", from: "phone" });
  await until(() => heard.a.length === 1);
  assert.deepEqual(heard.a[0], { t: "ping", from: "phone" });
  assert.equal(heard.other.length, 0);
  assert.match(server.seen[0], /^\/realtime\/v1\/websocket\?.*apikey=test-key/);
  a.close();
  b.close();
  other.close();
  await new Promise((r) => setTimeout(r, 400));
  await server.close();
});
