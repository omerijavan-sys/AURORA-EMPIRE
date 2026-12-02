import assert from "node:assert/strict";
import test from "node:test";
import { drawCard, lockReason, pile, timerFor } from "../lib/cards";
import { PUNISHMENTS, WHEEL_SIZE } from "../lib/content/punishments";
import { countVotes, emptyTally, MAX_PLAYERS, newGame, play, pointsFor, settle, type Action } from "../lib/game";
import { badgesFor, rank, record, tonight } from "../lib/stats";
import { planSpin, planWheel } from "../lib/spin";
import type { Card, GameState } from "../lib/types";

const run = (state: GameState, ...actions: Action[]) => actions.reduce(play, state);
const seeded = (seed = 1) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const crew = () => run(newGame(), { type: "add", id: "a", name: "Amina" }, { type: "add", id: "b", name: "Brian" }, { type: "add", id: "c", name: "Chebet" });
const dare: Card = { id: "de-x", kind: "dare", level: "extreme", text: "Sing." };

function landedOn(state: GameState, id: string): GameState {
  const spin = planSpin(state.counter + 1, state.players.map((p) => p.id), id, state.bottle, seeded());
  return run(state, { type: "spin", spin }, { type: "landed", spinId: spin.id });
}

test("a turn passes and scores", () => {
  let game = landedOn(crew(), "b");
  assert.equal(game.phase.name, "choose");
  game = run(game, { type: "card", card: dare }, { type: "done" });
  assert.equal(game.phase.name, "vote");
  game = run(game, { type: "vote", voterId: "a", choice: "pass" }, { type: "vote", voterId: "b", choice: "fail" });
  assert.deepEqual(game.phase.name === "vote" && game.phase.votes, { a: "pass" }, "nobody votes on their own dare");
  game = play(game, { type: "decide", choice: "pass" });
  assert.equal(game.phase.name, "result");
  assert.equal(game.tallies.b.points, pointsFor(dare));
  assert.equal(game.tallies.b.dares, 1);
  assert.equal(game.turns, 1);
});

test("fail goes to the wheel and then to a forfeit", () => {
  let game = run(landedOn(crew(), "a"), { type: "card", card: dare }, { type: "done" }, { type: "decide", choice: "fail" });
  assert.equal(game.phase.name, "wheel");
  assert.equal(play(game, { type: "punished" }), game, "no leaving before the wheel is spun");
  const wheel = planWheel(game.counter + 1, PUNISHMENTS.length, WHEEL_SIZE, 0, seeded(7));
  game = play(game, { type: "wheel", wheel });
  assert.equal(play(game, { type: "punished" }), game, "nor before it stops");
  game = run(game, { type: "wheelLanded", wheelId: wheel.id }, { type: "punished" });
  assert.deepEqual(game.phase, { name: "result", playerId: "a", outcome: "failed", points: 0, punishment: wheel.slices[wheel.winner] });
});

test("refusing is counted; skipping an extreme card is free", () => {
  const refused = run(landedOn(crew(), "c"), { type: "refuse" });
  assert.equal(refused.tallies.c.refused, 1);
  assert.equal(refused.phase.name, "wheel");
  const skipped = run(landedOn(crew(), "c"), { type: "card", card: dare }, { type: "skip" });
  assert.equal(skipped.phase.name, "result");
  assert.equal(skipped.tallies.c.refused, 0);
  assert.equal(skipped.tallies.c.skipped, 1);
  const mild = run(landedOn(crew(), "c"), { type: "card", card: { ...dare, level: "spicy" } });
  assert.equal(play(mild, { type: "skip" }), mild);
});

test("the table holds up when people come and go", () => {
  let game = crew();
  for (let i = 0; i < 30; i++) game = play(game, { type: "add", id: `x${i}`, name: `X${i}` });
  assert.equal(game.players.length, MAX_PLAYERS);
  assert.equal(new Set(game.players.map((p) => p.colour)).size, MAX_PLAYERS);
  const turn = landedOn(crew(), "a");
  assert.equal(play(turn, { type: "remove", playerId: "a" }).phase.name, "ready");
  assert.equal(play(turn, { type: "remove", playerId: "b" }).phase.name, "choose");
  const spin = planSpin(1, ["a", "b", "c"], "b", 0, seeded());
  const turning = play(crew(), { type: "spin", spin });
  assert.equal(play(turning, { type: "add", id: "d", name: "Dee" }), turning);
  assert.equal(settle(turning).phase.name, "choose", "a saved spin comes to rest");
  const alone = run(newGame(), { type: "add", id: "a", name: "A" });
  assert.equal(play(alone, { type: "spin", spin }), alone, "one player cannot spin");
});

test("a new night keeps the people and clears the scores", () => {
  const game = run(landedOn(crew(), "a"), { type: "refuse" }, { type: "newNight" });
  assert.equal(game.players.length, 3);
  assert.deepEqual(game.tallies.a, emptyTally());
});

test("a tied vote goes to the player", () => {
  assert.equal(countVotes({ a: "pass", b: "fail" }), "pass");
  assert.equal(countVotes({ a: "fail", b: "fail", c: "pass" }), "fail");
  assert.equal(countVotes({}), "pass");
});

test("boards, badges and the all-time record", () => {
  const players = crew().players;
  const rows = tonight(players, { a: { ...emptyTally(), points: 16, passed: 4 }, b: { ...emptyTally(), refused: 2 } });
  assert.equal(rank(rows, "bravest")[0].name, "Amina");
  assert.equal(rank(rows, "refused")[0].name, "Brian");
  assert.equal(rank(rows, "coward").length, 1);
  assert.deepEqual(badgesFor(rows[0].tally).map((b) => b.id), ["legend", "fearless"]);
  assert.deepEqual(badgesFor(rows[1].tally).map((b) => b.id), ["coward"]);
  let board = record({}, players[0], emptyTally(), { ...emptyTally(), points: 3, passed: 1 });
  board = record(board, { ...players[0], name: "AMINA" }, emptyTally(), { ...emptyTally(), points: 2, passed: 1 });
  assert.equal(board.amina.tally.points, 5);
  assert.equal(record(board, players[0], { ...emptyTally(), points: 5 }, emptyTally()), board, "wiping tonight keeps all time");
});

test("cards do not repeat until a pile is used up, and reported cards stay gone", () => {
  const random = seeded(11);
  const used: string[] = [];
  const hidden = [pile("dare", "chill")[0].id];
  const size = pile("dare", "chill").length - 1;
  for (let i = 0; i < size; i++) used.push(drawCard("dare", "chill", used, hidden, random).id);
  assert.equal(new Set(used).size, size);
  assert.ok(!used.includes(hidden[0]));
  const again = drawCard("dare", "chill", used, hidden, random);
  assert.notEqual(again.id, used[used.length - 1]);
});

test("levels unlock by sharing and by friends joining", () => {
  assert.equal(lockReason("chill", { shares: 0, joined: 0 }), null);
  assert.ok(lockReason("spicy", { shares: 0, joined: 9 }));
  assert.equal(lockReason("spicy", { shares: 1, joined: 0 }), null);
  assert.ok(lockReason("extreme", { shares: 5, joined: 2 }));
  assert.equal(lockReason("extreme", { shares: 0, joined: 3 }), null);
});

test("timed dares are recognised", () => {
  assert.equal(timerFor("Dance for 30 seconds."), 30);
  assert.equal(timerFor("Plank for one minute."), 60);
  assert.equal(timerFor("Say hi to 20 people."), null);
});
