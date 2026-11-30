import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { countdown, dropTime, DROPS, isUnlocked, nextDrop } from "../lib/drops";
import { FileStore } from "../lib/server/file-store";
import * as app from "../lib/server/service";
import { SupabaseStore } from "../lib/server/supabase-store";
import type { Store } from "../lib/server/store";
import { crushLevel, crushTitle } from "../lib/stats";

const START = "2026-11-30";
const HOUR = 3_600_000;

/** The same rules run against the file store and, when one is offered, a real Postgres behind PostgREST. */
const remote = process.env.CRUSH_TEST_SUPABASE_URL;
const remoteKey = process.env.CRUSH_TEST_SUPABASE_KEY ?? "";

let phones = 0;
const phone = () => `phone-${String(++phones).padStart(4, "0")}-${process.pid}-abcdef`;
const caller = (ip = phone(), print = ip): app.Caller => ({ ipHash: ip, print });

/** Letters only, so handles are new on every run against a database that keeps rows. */
const run = Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 4).padEnd(4, "q");

async function world() {
  const folder = await mkdtemp(path.join(os.tmpdir(), "crush-"));
  const store: Store = remote ? new SupabaseStore(remote, remoteKey) : new FileStore(path.join(folder, "db.json"));
  let now = dropTime(0, START) - HOUR; // just before the first drop
  const ctx: app.Context = { store, now: () => now, seasonStart: START, wallAutoApprove: false };
  return {
    ctx,
    tick: (ms = 1000) => void (now += ms),
    at: (time: number) => void (now = time),
    done: () => rm(folder, { recursive: true, force: true }),
  };
}

type World = Awaited<ReturnType<typeof world>>;

const refused = (code: string) => (error: unknown) => {
  assert.ok(error instanceof app.AppError, String(error));
  assert.equal(error.code, code, error.message);
  return true;
};

async function member(w: World, name: string, extra: Record<string, unknown> = {}, who = caller()) {
  const deviceId = (extra.deviceId as string) ?? phone();
  const handle = `${name}_${run}`;
  const made = await app.createUser(w.ctx, { handle, adult: true, deviceId, ...extra }, who);
  w.tick();
  return { ...made, deviceId };
}

async function note(w: World, to: string, text: string, extra: Record<string, unknown> = {}, who = caller()) {
  const senderId = (extra.senderId as string) ?? phone();
  const result = await app.sendNote(w.ctx, { to, text, adult: true, senderId, ...extra }, who);
  w.tick();
  return { ...result, senderId };
}

test("making a link", async () => {
  const w = await world();
  const owner = await member(w, "Make", { town: "Kisumu" });
  assert.ok(owner.ownerKey.length >= 30);
  await assert.rejects(member(w, "make"), refused("taken"));
  await assert.rejects(app.createUser(w.ctx, { handle: `Minor_${run}`, deviceId: phone() }, caller()), refused("adult"));
  await assert.rejects(app.createUser(w.ctx, { handle: "no spaces", adult: true, deviceId: phone() }, caller()), refused("handle"));
  await assert.rejects(app.createUser(w.ctx, { handle: `Dev_${run}`, adult: true, deviceId: "short" }, caller()), refused("device"));
  assert.deepEqual(await app.profile(w.ctx, owner.handle.toUpperCase()), { handle: owner.handle, paused: false });
  assert.equal(await app.profile(w.ctx, "../../x"), null);
  await assert.rejects(app.inbox(w.ctx, "wrong-key-wrong-key-wrong"), refused("signed_out"));
  await assert.rejects(app.inbox(w.ctx, null), refused("signed_out"));
  const stored = await w.ctx.store.get("users", owner.handle.toLowerCase());
  assert.ok(stored && !JSON.stringify(stored).includes(owner.ownerKey), "the key itself is never stored");
  await w.done();
});

test("a sealed note gives nothing away, and three friends open one", async () => {
  const w = await world();
  const owner = await member(w, "Seal");
  const secret = "I have liked you since the first week of sem";
  await note(w, owner.handle, secret, { name: "Wanjiru", showLetter: true, town: "Nakuru", clue: "It was your laugh" });
  await note(w, owner.handle, "Second secret note here", { letter: "k", town: "Mars", clue: "made up clue" });

  let view = await app.inbox(w.ctx, owner.ownerKey);
  const text = JSON.stringify(view);
  assert.ok(!text.includes(secret) && !text.includes("Wanjiru"), "no words and no name while sealed");
  assert.ok(!text.includes("senderId") && !text.includes("senderPrint"));
  const [second, first] = view.notes;
  assert.deepEqual(first.hints, { letter: "W", town: "Nakuru", clue: "It was your laugh" });
  assert.equal(first.hasName, true);
  assert.deepEqual(second.hints, { letter: "K", town: null, clue: null }, "unknown towns and clues are dropped");
  assert.equal(view.stats.admirers, 2);
  assert.equal(view.stats.credits, 0);

  await assert.rejects(app.reveal(w.ctx, owner.ownerKey, { noteId: first.id }), refused("locked"));
  await member(w, "FriendA", { ref: owner.handle });
  await member(w, "FriendB", { ref: owner.handle });
  view = await app.inbox(w.ctx, owner.ownerKey);
  assert.deepEqual([view.stats.invites, view.stats.progress, view.stats.credits], [2, 2, 0]);
  await member(w, "FriendC", { ref: owner.handle });
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).stats.credits, 1);

  // Two taps at once on different notes must spend one opening only.
  const results = await Promise.allSettled([
    app.reveal(w.ctx, owner.ownerKey, { noteId: first.id }),
    app.reveal(w.ctx, owner.ownerKey, { noteId: second.id }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, "one credit, one note");
  view = await app.inbox(w.ctx, owner.ownerKey);
  const open = view.notes.filter((n) => !n.locked);
  assert.equal(open.length, 1);
  assert.equal(view.stats.credits, 0);
  // Opening it again costs nothing.
  const again = await app.reveal(w.ctx, owner.ownerKey, { noteId: open[0].id });
  assert.equal(again.locked, false);

  const stranger = await member(w, "Stranger");
  await assert.rejects(app.reveal(w.ctx, stranger.ownerKey, { noteId: first.id }), refused("no_note"));
  await w.done();
});

test("invites cannot be farmed from one phone or one network", async () => {
  const w = await world();
  const net = caller(`net-${run}`);
  const owner = await member(w, "Farm", {}, net);
  const count = async () => (await app.inbox(w.ctx, owner.ownerKey)).stats.invites;

  await member(w, "Self", { ref: owner.handle, deviceId: owner.deviceId });
  assert.equal(await count(), 0, "your own phone does not count");
  const same = phone();
  await member(w, "One", { ref: owner.handle, deviceId: same });
  await member(w, "Two", { ref: owner.handle, deviceId: same });
  assert.equal(await count(), 1, "a phone counts once");
  const older = phone();
  await member(w, "Plain", { deviceId: older });
  await member(w, "Later", { ref: owner.handle, deviceId: older });
  assert.equal(await count(), 1, "a phone that already had a link does not count");
  await member(w, "Nobody", { ref: "does_not_exist" });
  const shared = caller(`wifi-${run}`);
  for (let i = 0; i < app.MAX_INVITES_PER_NETWORK + 3; i++) await member(w, `Wifi${i}`, { ref: owner.handle }, shared);
  assert.equal(await count(), 1 + app.MAX_INVITES_PER_NETWORK, "one network only counts so many times");
  await w.done();
});

test("sending rules", async () => {
  const w = await world();
  const owner = await member(w, "Rules");
  await assert.rejects(note(w, owner.handle, "you are stupid"), refused("insult"));
  await assert.rejects(note(w, owner.handle, "I like you", { name: "idiot" }), refused("insult"));
  await assert.rejects(note(w, owner.handle, "call 0712345678"), refused("contact"));
  await assert.rejects(note(w, owner.handle, "I want to end my life"), refused("self_harm"));
  await assert.rejects(note(w, "ghost_link", "I like you"), refused("no_link"));
  await assert.rejects(note(w, owner.handle, "I like you", { adult: false }), refused("adult"));
  await assert.rejects(note(w, owner.handle, "I like you", { senderId: owner.deviceId }), refused("own_link"));
  await note(w, owner.handle, "bot text", { website: "http://spam" });
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).notes.length, 0, "nothing got through");

  const keen = phone();
  for (let i = 0; i < 5; i++) await note(w, owner.handle, `Note number ${i}`, { senderId: keen });
  await assert.rejects(note(w, owner.handle, "One too many", { senderId: keen }), refused("slow_down"));
  const view = await app.inbox(w.ctx, owner.ownerKey);
  assert.equal(view.notes.length, 5);
  assert.equal(view.stats.admirers, 1, "five notes from one phone are one admirer");

  await app.updateSettings(w.ctx, owner.ownerKey, { paused: true });
  await assert.rejects(note(w, owner.handle, "Are you there"), refused("paused"));
  await app.updateSettings(w.ctx, owner.ownerKey, { paused: false });
  await note(w, owner.handle, "Welcome back");
  await w.done();
});

test("block, report, delete and review", async () => {
  const w = await world();
  const owner = await member(w, "Guard");
  const pest = phone();
  const pestNet = caller(`pest-${run}`, `pest-print-${run}`);
  await note(w, owner.handle, "First from the pest", { senderId: pest }, pestNet);
  await note(w, owner.handle, "Second from the pest", { senderId: pest }, pestNet);
  await note(w, owner.handle, "A note from someone nice", { name: "Otieno" });

  let view = await app.inbox(w.ctx, owner.ownerKey);
  await app.blockNote(w.ctx, owner.ownerKey, { noteId: view.notes.at(-1)!.id });
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).notes.length, 1, "all their notes go");

  const quiet = await note(w, owner.handle, "Third try", { senderId: pest }, pestNet);
  assert.equal(quiet.sent, true, "the blocked sender is not told");
  await note(w, owner.handle, "New browser, same phone", {}, pestNet);
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).notes.length, 1);
  // Later, someone else on that network with the same kind of phone gets through. The pest still does not.
  w.tick(2 * HOUR);
  await note(w, owner.handle, "Still the pest", { senderId: pest }, pestNet);
  await note(w, owner.handle, "A neighbour with the same phone", {}, pestNet);
  const after = await app.inbox(w.ctx, owner.ownerKey);
  assert.equal(after.notes.length, 2);
  await app.deleteNote(w.ctx, owner.ownerKey, { noteId: after.notes[0].id });

  view = await app.inbox(w.ctx, owner.ownerKey);
  const nice = view.notes[0];
  await app.reportNote(w.ctx, owner.ownerKey, { noteId: nice.id, reason: "other", block: false });
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).notes.length, 0);
  const report = (await app.reviewQueue(w.ctx)).reports.find((r) => r.targetId === nice.id);
  assert.ok(report && report.text === "A note from someone nice");
  await app.review(w.ctx, { type: "report", id: report.id, action: "restore" });
  view = await app.inbox(w.ctx, owner.ownerKey);
  assert.equal(view.notes.length, 1);

  await app.deleteNote(w.ctx, owner.ownerKey, { noteId: nice.id });
  const row = await w.ctx.store.get("notes", nice.id);
  assert.equal(row?.body, "");
  assert.equal(row?.senderName, null);
  await assert.rejects(app.reveal(w.ctx, owner.ownerKey, { noteId: nice.id }), refused("no_note"));
  await w.done();
});

test("one network cannot flood one person", async () => {
  const w = await world();
  const owner = await member(w, "Flood");
  const source = caller(`flood-${run}`);
  for (let i = 0; i < app.MAX_NOTES_PER_NETWORK_PER_OWNER; i++) await note(w, owner.handle, `Hello number ${i}`, {}, source);
  await assert.rejects(note(w, owner.handle, "One more from here", {}, source), refused("slow_down"));
  const other = await member(w, "Calm");
  await note(w, other.handle, "Someone else is still reachable", {}, source);
  await note(w, owner.handle, "And others can still write", {});
  await w.done();
});

test("link views appear only after their drop and count phones once a day", async () => {
  const w = await world();
  const owner = await member(w, "Views");
  const visitor = phone();
  await app.recordView(w.ctx, owner.handle, { deviceId: visitor }, caller());
  await app.recordView(w.ctx, owner.handle, { deviceId: visitor }, caller());
  await app.recordView(w.ctx, owner.handle, { deviceId: owner.deviceId }, caller());
  await app.recordView(w.ctx, owner.handle, { deviceId: phone() }, caller());
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).stats.views, null);
  w.at(dropTime(0, START) + 1);
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).stats.views, 2);
  w.at(dropTime(1, START) + 1);
  await app.recordView(w.ctx, owner.handle, { deviceId: visitor }, caller());
  assert.equal((await app.inbox(w.ctx, owner.ownerKey)).stats.views, 3);
  await w.done();
});

test("the wall holds posts for review and counts each phone once", async () => {
  const w = await world();
  const first = await app.wallList(w.ctx, {});
  assert.equal(first.posts.length, 20);
  assert.ok(first.next === 20);

  const text = `Wall confession ${run}`;
  const posted = await app.wallPost(w.ctx, { text, mood: "bold", adult: true, deviceId: phone() }, caller());
  assert.equal(posted.status, "pending");
  assert.ok(!(await app.wallList(w.ctx, {})).posts.some((p) => p.text === text), "hidden until approved");
  const waiting = (await app.reviewQueue(w.ctx)).pending.find((p) => p.text === text)!;
  await app.review(w.ctx, { type: "wall", id: waiting.id, action: "approve" });
  const top = (await app.wallList(w.ctx, {})).posts[0];
  assert.equal(top.text, text, "real posts come first");
  assert.equal(top.example, false);
  assert.ok((await app.wallList(w.ctx, { mood: "funny" })).posts.every((p) => p.mood === "funny" && p.example));

  const fan = phone();
  for (let i = 0; i < 3; i++) await app.wallReact(w.ctx, { postId: top.id, kind: "like", deviceId: fan }, caller());
  const two = await app.wallReact(w.ctx, { postId: top.id, kind: "like", deviceId: phone() }, caller());
  assert.equal(two.count, 2);
  await app.wallReact(w.ctx, { postId: "ex-7", kind: "about", deviceId: fan }, caller());
  await assert.rejects(app.wallReact(w.ctx, { postId: "ex-9999", deviceId: fan }, caller()), refused("no_post"));

  assert.equal((await app.wallList(w.ctx, { sort: "loved" })).posts[0].text, text, "new until the drop, and it is new");
  w.at(dropTime(DROPS.findIndex((d) => d.id === "about"), START) + 1);
  const loved = await app.wallList(w.ctx, { sort: "loved" });
  assert.ok(loved.posts[0].likes >= 2);
  const about = await app.wallList(w.ctx, { sort: "about" });
  assert.ok(about.posts[0].aboutMe >= 1);

  await app.wallReport(w.ctx, { postId: top.id, reason: "bullying", deviceId: fan }, caller());
  assert.ok(!(await app.wallList(w.ctx, {})).posts.some((p) => p.id === top.id), "reported posts come down");
  const report = (await app.reviewQueue(w.ctx)).reports.find((r) => r.targetId === top.id)!;
  await app.review(w.ctx, { type: "report", id: report.id, action: "restore" });
  assert.ok((await app.wallList(w.ctx, {})).posts.some((p) => p.id === top.id));

  await assert.rejects(app.wallPost(w.ctx, { text: "you idiot", adult: true, deviceId: phone() }, caller()), refused("insult"));
  await w.done();
});

test("deleting an account erases it", async () => {
  const w = await world();
  const owner = await member(w, "Erase");
  await note(w, owner.handle, "Soon to be gone");
  await member(w, "Pal", { ref: owner.handle });
  await app.deleteAccount(w.ctx, owner.ownerKey);
  const id = owner.handle.toLowerCase();
  assert.equal(await app.profile(w.ctx, owner.handle), null);
  assert.equal(await w.ctx.store.count("notes", { where: { owner: id } }), 0);
  assert.equal(await w.ctx.store.count("invites", { where: { inviter: id } }), 0);
  await assert.rejects(app.inbox(w.ctx, owner.ownerKey), refused("signed_out"));
  await w.done();
});

test("the public pulse reports only real notes", async () => {
  const w = await world();
  w.at(dropTime(0, START) + 400 * 86_400_000 + Math.floor(Math.random() * 1000) * 86_400_000);
  if (!remote) assert.deepEqual(await app.pulse(w.ctx), { notesToday: 0, lastNoteAt: null, lastTown: null });
  const owner = await member(w, "Pulse");
  await note(w, owner.handle, "Hello from far away", { town: "Meru" });
  const after = await app.pulse(w.ctx);
  assert.ok(after.notesToday >= 1);
  assert.equal(after.lastTown, "Meru");
  await w.done();
});

test("drop times and the crush meter", () => {
  assert.equal(new Date(dropTime(0, START)).toISOString(), "2026-11-30T17:00:00.000Z", "8pm in Nairobi");
  assert.equal(isUnlocked("views", dropTime(0, START) - 1, START), false);
  assert.equal(isUnlocked("views", dropTime(0, START), START), true);
  assert.equal(nextDrop(dropTime(0, START), START)?.drop.id, "matatu");
  assert.equal(nextDrop(dropTime(DROPS.length - 1, START), START), null);
  assert.equal(DROPS.length, 14);
  assert.equal(countdown(3_723_000), "01:02:03");
  assert.equal(countdown(90_000_000), "1d 01:00:00");
  assert.equal(countdown(-5), "00:00:00");
  assert.equal(crushLevel(0, 0, 0, 0), 0);
  assert.equal(crushTitle(0), "Quiet season");
  let last = 0;
  for (let i = 1; i < 60; i++) {
    const level = crushLevel(i, i, 0, 0);
    assert.ok(level >= last && level <= 99);
    last = level;
  }
  assert.equal(crushTitle(87), "Main Character");
});
