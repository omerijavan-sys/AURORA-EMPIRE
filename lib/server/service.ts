/** Every rule of the game. Routes only translate HTTP into these calls. */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { EXAMPLES } from "../content/confessions";
import { allClues } from "../content/hints";
import { isUnlocked } from "../drops";
import { checkHandle } from "../handles";
import { moderate, type Verdict } from "../moderation";
import { crushLevel, crushTitle, INVITES_PER_OPEN } from "../stats";
import { isTown } from "../towns";
import type { Activity, Inbox, InboxNote, Mood, Profile, Pulse, WallPage, WallPost, WallSort } from "../types";
import type { NoteRow, Store, UserRow, WallRow } from "./store";

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface Context {
  store: Store;
  now: () => number;
  seasonStart: string;
  /** Publish wall posts without review. Off unless the owner turns it on. */
  wallAutoApprove: boolean;
}

/** Who is calling: salted hashes only, never a raw network address. */
export interface Caller {
  ipHash: string;
  /** Network plus browser, used only to keep a blocked sender out for a short while. */
  print: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/*
 * Campus Wi-Fi and mobile carriers put many people behind one network address, so limits
 * that count by network are generous. The limits that count by phone do the fine work.
 */
export const MAX_INVITES_PER_NETWORK = 15;
export const MAX_NOTES_PER_NETWORK_PER_OWNER = 30;
const PER_NETWORK_HOURLY = { links: 120, notes: 200, views: 2000, wall: 100, reactions: 2000, reports: 100 };
/**
 * Many Android phones look identical to a server, so matching a blocked sender by network
 * and browser is kept short: long enough to stop an instant retry, no longer.
 */
const PRINT_BLOCK = HOUR;
const WALL_PAGE = 20;
export const MOODS: readonly Mood[] = ["sweet", "funny", "dramatic", "bold"];
export const REPORT_REASONS = ["bullying", "sexual", "hate", "threat", "personal_info", "other"] as const;

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

type Input = Record<string, unknown>;

function deviceId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(value)) {
    throw new AppError(400, "device", "Something went wrong on this phone. Reload the page and try again.");
  }
  return value;
}

function requireAdult(value: unknown): void {
  if (value !== true) throw new AppError(403, "adult", "Aurora Crush is for people aged 18 and over. Confirm your age to continue.");
}

function passed(verdict: Verdict): string {
  if (!verdict.ok) throw new AppError(422, verdict.code, verdict.message);
  return verdict.text;
}

async function limit(ctx: Context, key: string, max: number, window: number): Promise<void> {
  const used = await ctx.store.bump(`rl:${key}:${Math.floor(ctx.now() / window)}`);
  if (used > max) throw new AppError(429, "slow_down", "That's a lot, very fast. Take a break and try again later.");
}

// Accounts

export async function createUser(ctx: Context, input: Input, caller: Caller) {
  requireAdult(input.adult);
  const check = checkHandle(input.handle);
  if (!check.ok) throw new AppError(422, "handle", check.message);
  const device = deviceId(input.deviceId);
  await limit(ctx, `user:${caller.ipHash}`, PER_NETWORK_HOURLY.links, HOUR);

  const ownerKey = randomBytes(24).toString("base64url");
  const created = await ctx.store.insert("users", {
    id: check.id,
    handle: check.handle,
    keyHash: sha256(ownerKey),
    town: isTown(input.town) ? input.town : null,
    paused: false,
    deviceId: device,
    createdAt: ctx.now(),
  });
  if (!created) throw new AppError(409, "taken", "That link is taken. Add a number or try another name.");

  await creditInvite(ctx, input.ref, check.id, device, caller);
  return { handle: check.handle, ownerKey };
}

/** A friend joining counts once per phone, never for yourself, and only a few times per network. */
async function creditInvite(ctx: Context, ref: unknown, invitee: string, device: string, caller: Caller) {
  if (typeof ref !== "string" || !/^[A-Za-z0-9_]{3,20}$/.test(ref)) return;
  const inviter = await ctx.store.get("users", ref.toLowerCase());
  if (!inviter || inviter.id === invitee || inviter.deviceId === device) return;
  // Only a phone's first link counts, so remaking links earns nothing.
  if ((await ctx.store.count("users", { where: { deviceId: device } })) > 1) return;
  const fromNetwork = await ctx.store.count("invites", { where: { inviter: inviter.id, ipHash: caller.ipHash } });
  if (fromNetwork >= MAX_INVITES_PER_NETWORK) return;
  await ctx.store.insert("invites", {
    id: device,
    inviter: inviter.id,
    invitee,
    ipHash: caller.ipHash,
    createdAt: ctx.now(),
  });
}

async function owner(ctx: Context, key: string | null): Promise<UserRow> {
  const found = key ? await ctx.store.list("users", { where: { keyHash: sha256(key) }, limit: 1 }) : [];
  if (!found[0]) throw new AppError(401, "signed_out", "This phone doesn't have the key to that inbox.");
  return found[0];
}

export async function profile(ctx: Context, handle: string): Promise<Profile | null> {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(handle)) return null;
  const user = await ctx.store.get("users", handle.toLowerCase());
  return user ? { handle: user.handle, paused: user.paused } : null;
}

export async function recordView(ctx: Context, handle: string, input: Input, caller: Caller) {
  const device = deviceId(input.deviceId);
  const user = await ctx.store.get("users", handle.toLowerCase());
  if (!user || user.deviceId === device) return { ok: true };
  await limit(ctx, `view:${caller.ipHash}`, PER_NETWORK_HOURLY.views, HOUR);
  const today = Math.floor(ctx.now() / DAY);
  if ((await ctx.store.bump(`seen:${user.id}:${device}:${today}`)) === 1) await ctx.store.bump(`views:${user.id}`);
  return { ok: true };
}

// Sending

export async function sendNote(ctx: Context, input: Input, caller: Caller) {
  // A hidden field only bots fill in. Pretend it worked.
  if (input.website) return { sent: true };
  requireAdult(input.adult);
  const sender = deviceId(input.senderId);
  const to = typeof input.to === "string" ? input.to.toLowerCase() : "";
  const user = to ? await ctx.store.get("users", to) : null;
  if (!user) throw new AppError(404, "no_link", "That link doesn't exist.");
  if (user.paused) throw new AppError(403, "paused", `${user.handle} isn't taking notes right now.`);
  if (user.deviceId === sender) {
    throw new AppError(403, "own_link", "That's your own link. Share it so other people can send you notes.");
  }
  await limit(ctx, `note:${caller.ipHash}`, PER_NETWORK_HOURLY.notes, HOUR);

  const body = passed(moderate(input.text, 280));
  const rawName = typeof input.name === "string" ? input.name.trim() : "";
  const senderName = rawName ? passed(moderate(rawName, 24)).replace(/\n/g, " ") : null;

  let letter: string | null = null;
  if (senderName && input.showLetter === true) letter = senderName.match(/\p{L}/u)?.[0].toUpperCase() ?? null;
  else if (!senderName && typeof input.letter === "string" && /^[A-Za-z]$/.test(input.letter)) {
    letter = input.letter.toUpperCase();
  }
  const clue = typeof input.clue === "string" && allClues(true).includes(input.clue) ? input.clue : null;

  await limit(ctx, `pair:${sender}:${user.id}`, 5, DAY);
  // Stops one source flooding one person by pretending to be many phones.
  await limit(ctx, `target:${caller.ipHash}:${user.id}`, MAX_NOTES_PER_NETWORK_PER_OWNER, DAY);

  // Blocked senders are told it worked, so they have no reason to try another way.
  const blocks = await ctx.store.list("blocks", { where: { owner: user.id } });
  if (blocks.some((b) => b.senderId === sender || (b.senderPrint === caller.print && ctx.now() - b.createdAt < PRINT_BLOCK))) {
    return { sent: true };
  }

  await ctx.store.insert("notes", {
    id: randomUUID(),
    owner: user.id,
    body,
    senderName,
    letter,
    town: isTown(input.town) ? input.town : null,
    clue,
    senderId: sender,
    senderPrint: caller.print,
    status: "delivered",
    createdAt: ctx.now(),
  });
  return { sent: true };
}

// Inbox

/** A locked note never carries its words or the sender's name. */
function present(note: NoteRow, opened: boolean): InboxNote {
  const base = {
    id: note.id,
    createdAt: note.createdAt,
    hints: { letter: note.letter, town: note.town, clue: note.clue },
    hasName: note.senderName !== null,
  };
  return opened
    ? { ...base, locked: false, text: note.body, name: note.senderName }
    : { ...base, locked: true, lines: Math.max(1, Math.min(4, Math.ceil(note.body.length / 34))) };
}

export async function inbox(ctx: Context, key: string | null): Promise<Inbox> {
  const user = await owner(ctx, key);
  const where = { owner: user.id };
  const [notes, unlocks, invites, inviteCount, counters] = await Promise.all([
    ctx.store.list("notes", { where: { ...where, status: "delivered" }, newestFirst: true, limit: 200 }),
    ctx.store.list("unlocks", { where }),
    ctx.store.list("invites", { where: { inviter: user.id }, newestFirst: true, limit: 5 }),
    ctx.store.count("invites", { where: { inviter: user.id } }),
    ctx.store.counters([`views:${user.id}`]),
  ]);
  const opened = new Set(unlocks.map((u) => u.noteId));
  const views = counters[`views:${user.id}`] ?? 0;
  const admirers = new Set(notes.map((n) => n.senderId)).size;
  const level = crushLevel(admirers, notes.length, inviteCount, views);

  const activity: Activity[] = [
    ...notes.slice(0, 5).map((n): Activity => ({ kind: "note", at: n.createdAt, town: n.town })),
    ...invites.map((i): Activity => ({ kind: "invite", at: i.createdAt, town: null })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 5);

  return {
    handle: user.handle,
    town: user.town,
    paused: user.paused,
    stats: {
      notes: notes.length,
      admirers,
      invites: inviteCount,
      views: isUnlocked("views", ctx.now(), ctx.seasonStart) ? views : null,
      level,
      title: crushTitle(level),
      credits: Math.max(0, Math.floor(inviteCount / INVITES_PER_OPEN) - unlocks.length),
      progress: inviteCount % INVITES_PER_OPEN,
    },
    notes: notes.map((n) => present(n, opened.has(n.id))),
    activity,
  };
}

async function ownNote(ctx: Context, key: string | null, noteId: unknown) {
  const user = await owner(ctx, key);
  const note = typeof noteId === "string" ? await ctx.store.get("notes", noteId) : null;
  if (!note || note.owner !== user.id) throw new AppError(404, "no_note", "That note is no longer here.");
  return { user, note };
}

export async function reveal(ctx: Context, key: string | null, input: Input): Promise<InboxNote> {
  const { user, note } = await ownNote(ctx, key, input.noteId);
  if (note.status !== "delivered") throw new AppError(404, "no_note", "That note is no longer here.");

  // Each opening takes a numbered slot. Two taps at once cannot take the same one.
  for (let attempt = 0; attempt < 5; attempt++) {
    const unlocks = await ctx.store.list("unlocks", { where: { owner: user.id } });
    if (unlocks.some((u) => u.noteId === note.id)) return present(note, true);
    const invites = await ctx.store.count("invites", { where: { inviter: user.id } });
    if (unlocks.length >= Math.floor(invites / INVITES_PER_OPEN)) {
      const missing = (unlocks.length + 1) * INVITES_PER_OPEN - invites;
      throw new AppError(403, "locked", `Invite ${missing} more ${missing === 1 ? "friend" : "friends"} to open this note.`);
    }
    const slot = unlocks.length + 1;
    const taken = await ctx.store.insert("unlocks", {
      id: `${user.id}:${slot}`,
      owner: user.id,
      noteId: note.id,
      createdAt: ctx.now(),
    });
    if (taken) return present(note, true);
  }
  throw new AppError(409, "busy", "Try that again.");
}

async function blockSender(ctx: Context, note: NoteRow) {
  await ctx.store.insert("blocks", {
    id: `${note.owner}:${note.senderId}`,
    owner: note.owner,
    senderId: note.senderId,
    senderPrint: note.senderPrint,
    createdAt: ctx.now(),
  });
  const theirs = await ctx.store.list("notes", { where: { owner: note.owner, senderId: note.senderId, status: "delivered" } });
  for (const other of theirs) await ctx.store.update("notes", other.id, { status: "blocked" });
}

function reason(value: unknown): string {
  return (REPORT_REASONS as readonly unknown[]).includes(value) ? (value as string) : "other";
}

export async function reportNote(ctx: Context, key: string | null, input: Input) {
  const { user, note } = await ownNote(ctx, key, input.noteId);
  await ctx.store.insert("reports", {
    id: randomUUID(),
    kind: "note",
    targetId: note.id,
    owner: user.id,
    reason: reason(input.reason),
    body: note.body,
    status: "open",
    createdAt: ctx.now(),
  });
  if (input.block === true) await blockSender(ctx, note);
  await ctx.store.update("notes", note.id, { status: "reported" });
  return { ok: true };
}

export async function blockNote(ctx: Context, key: string | null, input: Input) {
  const { note } = await ownNote(ctx, key, input.noteId);
  await blockSender(ctx, note);
  return { ok: true };
}

export async function deleteNote(ctx: Context, key: string | null, input: Input) {
  const { note } = await ownNote(ctx, key, input.noteId);
  // The words and name are erased, not just hidden.
  await ctx.store.update("notes", note.id, { status: "deleted", body: "", senderName: null });
  return { ok: true };
}

export async function updateSettings(ctx: Context, key: string | null, input: Input) {
  const user = await owner(ctx, key);
  const patch: Partial<UserRow> = {};
  if (typeof input.paused === "boolean") patch.paused = input.paused;
  if (input.town === null || isTown(input.town)) patch.town = input.town;
  if (Object.keys(patch).length) await ctx.store.update("users", user.id, patch);
  return { ok: true };
}

export async function deleteAccount(ctx: Context, key: string | null) {
  const user = await owner(ctx, key);
  await ctx.store.remove("notes", { owner: user.id });
  await ctx.store.remove("unlocks", { owner: user.id });
  await ctx.store.remove("invites", { inviter: user.id });
  await ctx.store.remove("blocks", { owner: user.id });
  await ctx.store.remove("reports", { owner: user.id });
  await ctx.store.remove("users", { id: user.id });
  return { ok: true };
}

export async function pulse(ctx: Context): Promise<Pulse> {
  const since = ctx.now() - DAY;
  const [notesToday, latest] = await Promise.all([
    ctx.store.count("notes", { where: { status: "delivered" }, since }),
    ctx.store.list("notes", { where: { status: "delivered" }, since, newestFirst: true, limit: 1 }),
  ]);
  return { notesToday, lastNoteAt: latest[0]?.createdAt ?? null, lastTown: latest[0]?.town ?? null };
}

// Wall

const exampleId = (index: number) => `ex-${index + 1}`;

/** A steady shuffle that changes each day, so the sample posts don't always lead with the same ones. */
function exampleOrder(day: number): number[] {
  return EXAMPLES.map((_, i) => i).sort((a, b) =>
    sha256(`${day}:${a}`).localeCompare(sha256(`${day}:${b}`)),
  );
}

type Draft = Omit<WallPost, "likes" | "aboutMe">;

async function withCounts(ctx: Context, drafts: Draft[]): Promise<WallPost[]> {
  const ids = drafts.flatMap((p) => [`wall:${p.id}:like`, `wall:${p.id}:about`]);
  const counts: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += 80) Object.assign(counts, await ctx.store.counters(ids.slice(i, i + 80)));
  return drafts.map((p) => ({ ...p, likes: counts[`wall:${p.id}:like`] ?? 0, aboutMe: counts[`wall:${p.id}:about`] ?? 0 }));
}

export async function wallList(ctx: Context, query: { sort?: unknown; mood?: unknown; offset?: unknown }): Promise<WallPage> {
  const requested: WallSort = query.sort === "loved" || query.sort === "about" ? query.sort : "new";
  const gate = requested === "loved" ? "loved" : requested === "about" ? "about" : null;
  const sort: WallSort = gate && !isUnlocked(gate, ctx.now(), ctx.seasonStart) ? "new" : requested;
  const mood = MOODS.includes(query.mood as Mood) ? (query.mood as Mood) : null;
  const offset = Math.max(0, Math.floor(Number(query.offset) || 0));

  const live = await ctx.store.list("wall", {
    where: mood ? { status: "live", mood } : { status: "live" },
    newestFirst: true,
    limit: 300,
  });
  const real: Draft[] = live.map((r: WallRow) => ({
    id: r.id, text: r.body, town: r.town, mood: r.mood, createdAt: r.createdAt, example: false,
  }));
  const samples: Draft[] = exampleOrder(Math.floor(ctx.now() / DAY))
    .filter((i) => !mood || EXAMPLES[i][0] === mood)
    .map((i) => ({ id: exampleId(i), text: EXAMPLES[i][1], town: null, mood: EXAMPLES[i][0], createdAt: 0, example: true }));
  const all = [...real, ...samples];

  const end = offset + WALL_PAGE;
  const next = end < all.length ? end : null;
  if (sort === "new") return { posts: await withCounts(ctx, all.slice(offset, end)), next };

  const counted = await withCounts(ctx, all);
  counted.sort((a, b) => (sort === "loved" ? b.likes - a.likes : b.aboutMe - a.aboutMe));
  return { posts: counted.slice(offset, end), next };
}

export async function wallPost(ctx: Context, input: Input, caller: Caller) {
  requireAdult(input.adult);
  const device = deviceId(input.deviceId);
  const body = passed(moderate(input.text, 240));
  const mood = MOODS.includes(input.mood as Mood) ? (input.mood as Mood) : "sweet";
  await limit(ctx, `wall:${device}`, 4, HOUR);
  await limit(ctx, `wall-ip:${caller.ipHash}`, PER_NETWORK_HOURLY.wall, HOUR);
  const status = ctx.wallAutoApprove ? "live" : "pending";
  await ctx.store.insert("wall", {
    id: randomUUID(),
    body,
    town: isTown(input.town) ? input.town : null,
    mood,
    status,
    deviceId: device,
    createdAt: ctx.now(),
  });
  return { status };
}

async function wallTarget(ctx: Context, id: unknown): Promise<{ id: string; body: string; row: WallRow | null }> {
  if (typeof id === "string") {
    const sample = /^ex-(\d+)$/.exec(id);
    if (sample) {
      const found = EXAMPLES[Number(sample[1]) - 1];
      if (found) return { id, body: found[1], row: null };
    } else {
      const row = await ctx.store.get("wall", id);
      if (row && row.status === "live") return { id, body: row.body, row };
    }
  }
  throw new AppError(404, "no_post", "That post is no longer here.");
}

export async function wallReact(ctx: Context, input: Input, caller: Caller) {
  const device = deviceId(input.deviceId);
  const kind = input.kind === "about" ? "about" : "like";
  const post = await wallTarget(ctx, input.postId);
  await limit(ctx, `react:${caller.ipHash}`, PER_NETWORK_HOURLY.reactions, HOUR);
  const counter = `wall:${post.id}:${kind}`;
  const first = (await ctx.store.bump(`reacted:${post.id}:${kind}:${device}`)) === 1;
  const total = first ? await ctx.store.bump(counter) : (await ctx.store.counters([counter]))[counter];
  return { count: total };
}

export async function wallReport(ctx: Context, input: Input, caller: Caller) {
  const device = deviceId(input.deviceId);
  const post = await wallTarget(ctx, input.postId);
  await limit(ctx, `report:${caller.ipHash}`, PER_NETWORK_HOURLY.reports, HOUR);
  await ctx.store.insert("reports", {
    id: `wall:${post.id}:${device}`,
    kind: "wall",
    targetId: post.id,
    owner: null,
    reason: reason(input.reason),
    body: post.body,
    status: "open",
    createdAt: ctx.now(),
  });
  // A reported post comes down at once and waits for a person to decide.
  if (post.row) await ctx.store.update("wall", post.row.id, { status: "hidden" });
  return { ok: true };
}

// Review (admin)

export async function reviewQueue(ctx: Context) {
  const [pending, reports] = await Promise.all([
    ctx.store.list("wall", { where: { status: "pending" }, limit: 100 }),
    ctx.store.list("reports", { where: { status: "open" }, newestFirst: true, limit: 100 }),
  ]);
  return {
    pending: pending.map((p) => ({ id: p.id, text: p.body, town: p.town, mood: p.mood, createdAt: p.createdAt })),
    reports: reports.map((r) => ({
      id: r.id, kind: r.kind, targetId: r.targetId, owner: r.owner, reason: r.reason, text: r.body, createdAt: r.createdAt,
    })),
  };
}

export async function review(ctx: Context, input: Input) {
  const id = typeof input.id === "string" ? input.id : "";
  if (input.type === "wall") {
    if (!(await ctx.store.get("wall", id))) throw new AppError(404, "no_post", "Post not found.");
    await ctx.store.update("wall", id, { status: input.action === "approve" ? "live" : "hidden" });
    return { ok: true };
  }
  const report = await ctx.store.get("reports", id);
  if (!report) throw new AppError(404, "no_report", "Report not found.");
  if (input.action === "restore") {
    if (report.kind === "wall") await ctx.store.update("wall", report.targetId, { status: "live" });
    else await ctx.store.update("notes", report.targetId, { status: "delivered" });
  }
  await ctx.store.update("reports", id, { status: "closed" });
  return { ok: true };
}
