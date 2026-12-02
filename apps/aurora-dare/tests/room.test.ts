import assert from "node:assert/strict";
import test from "node:test";
import { drawCard, lockReason } from "../lib/cards";
import { PUNISHMENTS, WHEEL_SIZE } from "../lib/content/punishments";
import { newGame, play, type Action } from "../lib/game";
import { Guest, PING_EVERY } from "../lib/room/guest";
import { GONE_AFTER, Host, HOST_BEAT } from "../lib/room/host";
import { asGuestMessage, asHostMessage, makeCode, readCode, type Message } from "../lib/room/protocol";
import { planSpin, planWheel } from "../lib/spin";
import type { GameState, Unlocks } from "../lib/types";

const seeded = (seed = 4) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

/** A host and its friends wired together in memory, with a clock we move by hand. */
function party() {
  let game: GameState = newGame();
  let unlocks: Unlocks = { shares: 0, joined: 0 };
  let time = 1_000_000;
  let ids = 0;
  const random = seeded();
  const guests: Guest[] = [];
  const act = (action: Action) => void (game = play(game, action));
  const deliver = (message: Message) => guests.forEach((g) => g.receive(JSON.parse(JSON.stringify(message))));
  const host = new Host({
    clock: () => time,
    game: () => game,
    unlocks: () => unlocks,
    act,
    spin: () => act({ type: "spin", spin: planSpin(game.counter + 1, game.players.map((p) => p.id), game.players[0].id, game.bottle, random) }),
    card: (kind, level) => {
      if (!lockReason(level, unlocks)) act({ type: "card", card: drawCard(kind, level, game.used, [], random) });
    },
    wheel: () => act({ type: "wheel", wheel: planWheel(game.counter + 1, PUNISHMENTS.length, WHEEL_SIZE, 0, random) }),
    joined: (n) => void (unlocks = { ...unlocks, joined: Math.max(unlocks.joined, n) }),
    send: deliver,
    newId: () => `id${++ids}`,
  });
  const join = (phone: string, name: string) => {
    const guest = new Guest({ clock: () => time, send: (m) => host.receive(JSON.parse(JSON.stringify(m))), changed: () => {} }, phone, name);
    guests.push(guest);
    guest.tick();
    return guest;
  };
  return { host, join, act, game: () => game, unlocks: () => unlocks, wait: (ms: number) => void (time += ms) };
}

test("three friends join, unlock Extreme, and see the same table", () => {
  const room = party();
  const a = room.join("phone-a", "Amina");
  const b = room.join("phone-b", "Brian");
  assert.equal(room.unlocks().joined, 2);
  assert.ok(lockReason("extreme", room.unlocks()));
  const c = room.join("phone-c", "Chebet");
  assert.equal(lockReason("extreme", room.unlocks()), null);
  for (const g of [a, b, c]) {
    assert.equal(g.state.status, "in");
    assert.equal(g.state.view!.players.length, 3);
  }
  assert.equal(room.game().players.every((p) => p.remote), true);
});

test("a name the host typed is claimed; a taken or rude name is refused", () => {
  const room = party();
  room.act({ type: "add", id: "typed", name: "Mo" });
  const mo = room.join("phone-mo", "mo");
  assert.equal(mo.state.playerId, "typed");
  const copy = room.join("phone-2", "Mo");
  assert.equal(copy.state.status, "rejected");
  const rude = room.join("phone-3", "fuck");
  assert.equal(rude.state.status, "rejected");
  assert.equal(room.game().players.length, 1);
});

test("only the player whose turn it is can act, and friends' votes count", () => {
  const room = party();
  const a = room.join("phone-a", "Amina");
  const b = room.join("phone-b", "Brian");
  const c = room.join("phone-c", "Chebet");
  b.move({ type: "spin" });
  assert.equal(room.game().phase.name, "spinning");
  const spin = room.game().phase;
  assert.equal(spin.name, "spinning");
  if (spin.name === "spinning") room.act({ type: "landed", spinId: spin.spin.id });
  room.host.publish();
  b.move({ type: "card", kind: "dare", level: "chill" });
  assert.equal(room.game().phase.name, "choose", "not Brian's turn");
  a.move({ type: "card", kind: "dare", level: "spicy" });
  assert.equal(room.game().phase.name, "choose", "Spicy is still locked");
  a.move({ type: "card", kind: "dare", level: "chill" });
  assert.equal(room.game().phase.name, "card");
  c.move({ type: "proof" });
  assert.equal(room.game().tallies[a.state.playerId!].proofs, 1);
  a.move({ type: "done" });
  room.host.publish();
  b.vote("fail");
  room.host.publish();
  c.vote("fail");
  const vote = room.game().phase;
  assert.equal(vote.name === "vote" && Object.keys(vote.votes).length, 2);
});

test("silent phones are dropped and come back by themselves", () => {
  const room = party();
  const a = room.join("phone-a", "Amina");
  room.wait(GONE_AFTER + 1);
  room.host.tick();
  assert.equal(room.host.connected().length, 0);
  assert.equal(room.game().players[0].remote, false);
  assert.equal(room.game().players.length, 1, "their seat is kept");
  a.tick();
  assert.equal(a.state.status, "knocking", "told to say hello again");
  a.tick();
  assert.equal(a.state.status, "in");
  assert.equal(room.game().players.length, 1);
  assert.equal(room.game().players[0].remote, true);
});

test("a seated phone keeps its seat with few messages", () => {
  let game: GameState = newGame();
  let time = 0;
  const sent: string[] = [];
  const host = new Host({
    clock: () => time, game: () => game, unlocks: () => ({ shares: 0, joined: 0 }), act: (a) => void (game = play(game, a)),
    spin: () => {}, card: () => {}, wheel: () => {}, joined: () => {}, send: (m) => guest.receive(m), newId: () => "p1",
  });
  const guest: Guest = new Guest({ clock: () => time, send: (m) => (sent.push(m.t), host.receive(m)), changed: () => {} }, "phone", "Amina");
  guest.tick();
  // Ten quiet minutes, with both sides on their usual timers.
  for (time = 500; time <= 600_000; time += 500) {
    if (time % 2500 === 0) guest.tick();
    if (time % HOST_BEAT === 0) host.tick();
    assert.equal(host.connected().length, 1, `still seated at ${time}`);
  }
  assert.equal(guest.state.status, "in");
  assert.equal(guest.state.quiet, false);
  assert.ok(sent.length <= 600_000 / PING_EVERY + 2, `${sent.length} messages`);
  assert.ok(GONE_AFTER > PING_EVERY * 2, "one lost ping does not drop a friend");
});

test("removal and closing reach the friend", () => {
  const room = party();
  const a = room.join("phone-a", "Amina");
  const b = room.join("phone-b", "Brian");
  room.act({ type: "remove", playerId: a.state.playerId! });
  room.host.tick();
  assert.equal(a.state.status, "kicked");
  a.tick();
  assert.equal(room.game().players.length, 1, "a removed friend does not walk back in");
  assert.equal(b.state.status, "in");
  room.host.close();
  assert.equal(b.state.status, "closed");
});

test("a reloaded host lets everyone back to their seats", () => {
  const first = party();
  const a = first.join("phone-a", "Amina");
  // A new host with the same saved table, which knows no phones yet.
  const messages: Message[] = [];
  const again = new Host({
    clock: () => 2_000_000, game: first.game, unlocks: first.unlocks, act: first.act, spin: () => {}, card: () => {}, wheel: () => {}, joined: () => {},
    send: (m) => {
      messages.push(m);
      a.receive(m);
    },
    newId: () => "new",
  });
  again.receive({ t: "ping", from: "phone-a" });
  assert.equal(a.state.status, "knocking");
  again.receive({ t: "hello", from: "phone-a", name: "Amina" });
  assert.equal(a.state.status, "in");
  assert.equal(first.game().players.length, 1);
});

test("a roll call brings seated friends straight back", () => {
  const first = party();
  const a = first.join("phone-a", "Amina");
  let host!: Host;
  const b = new Guest({ clock: () => 2_000_000, send: (m) => host.receive(m), changed: () => {} }, "phone-a", "Amina");
  b.state = { ...a.state };
  host = new Host({
    clock: () => 2_000_000, game: first.game, unlocks: first.unlocks, act: first.act, spin: () => {}, card: () => {}, wheel: () => {}, joined: () => {},
    send: (m) => b.receive(JSON.parse(JSON.stringify(m))),
    newId: () => "new",
  });
  host.rollcall();
  assert.deepEqual(host.connected(), [a.state.playerId]);
  assert.equal(b.state.status, "in");
  assert.equal(first.game().players.length, 1);
});

test("leaving frees the connection", () => {
  const room = party();
  const a = room.join("phone-a", "Amina");
  a.leave();
  assert.equal(room.host.connected().length, 0);
});

test("rubbish from the channel is ignored", () => {
  for (const raw of [null, 5, "hi", [], {}, { t: "move", from: "x", move: { type: "newNight" } }, { t: "vote", from: "x", choice: "maybe", turn: 1 }, { t: "hello", from: "x".repeat(99), name: "A" }, { t: "move", from: "x", move: { type: "card", kind: "dare", level: "wild" } }]) {
    assert.equal(asGuestMessage(raw), null, JSON.stringify(raw));
  }
  for (const raw of [null, { t: "state", seq: 1, view: {} }, { t: "welcome", to: "x" }, { t: "state", seq: 1, view: { players: [], tallies: {}, unlocks: {}, phase: { name: "oops" }, bottle: 0, turns: 0 } }]) {
    assert.equal(asHostMessage(raw), null, JSON.stringify(raw));
  }
});

test("room codes are made and read", () => {
  const random = seeded(8);
  for (let i = 0; i < 100; i++) assert.match(makeCode(random), /^DARE-\d{4}$/);
  for (const text of ["DARE-8821", "dare8821", "8821", " Dare 8821 ", "https://x.test/?room=DARE-8821"]) assert.equal(readCode(text), "DARE-8821", text);
  for (const text of ["", "88", "88212", "hello", "DARE-"]) assert.equal(readCode(text), null, text);
});
