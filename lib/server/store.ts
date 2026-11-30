/**
 * The storage contract. Two implementations: a JSON file for `npm run dev`
 * and Supabase for the live site. All rules live in service.ts, not here.
 */
import type { Mood } from "../types";

export interface Base {
  id: string;
  createdAt: number;
}

export interface UserRow extends Base {
  handle: string;
  keyHash: string;
  town: string | null;
  paused: boolean;
  deviceId: string;
}

export interface NoteRow extends Base {
  owner: string;
  body: string;
  senderName: string | null;
  letter: string | null;
  town: string | null;
  clue: string | null;
  senderId: string;
  senderPrint: string;
  status: "delivered" | "reported" | "blocked" | "deleted";
}

export interface UnlockRow extends Base {
  owner: string;
  noteId: string;
}

export interface InviteRow extends Base {
  inviter: string;
  invitee: string;
  ipHash: string;
}

export interface BlockRow extends Base {
  owner: string;
  senderId: string;
  senderPrint: string;
}

export interface WallRow extends Base {
  body: string;
  town: string | null;
  mood: Mood;
  status: "pending" | "live" | "hidden";
  deviceId: string;
}

export interface ReportRow extends Base {
  kind: "note" | "wall";
  targetId: string;
  owner: string | null;
  reason: string;
  body: string;
  status: "open" | "closed";
}

export interface Tables {
  users: UserRow;
  notes: NoteRow;
  unlocks: UnlockRow;
  invites: InviteRow;
  blocks: BlockRow;
  wall: WallRow;
  reports: ReportRow;
}

export type Table = keyof Tables;

/** Columns besides `id` that must be unique. The SQL schema has matching indexes. */
export const UNIQUE: Partial<Record<Table, string[]>> = { users: ["keyHash"], unlocks: ["noteId"] };

export interface Query<T> {
  /** Equality filters. An array means "any of these". */
  where?: { [K in keyof T]?: T[K] | T[K][] };
  /** Only rows created at or after this time. */
  since?: number;
  newestFirst?: boolean;
  limit?: number;
}

export interface Store {
  get<K extends Table>(table: K, id: string): Promise<Tables[K] | null>;
  list<K extends Table>(table: K, query?: Query<Tables[K]>): Promise<Tables[K][]>;
  count<K extends Table>(table: K, query?: Query<Tables[K]>): Promise<number>;
  /** False when the id or a unique column is already taken. */
  insert<K extends Table>(table: K, row: Tables[K]): Promise<boolean>;
  update<K extends Table>(table: K, id: string, patch: Partial<Tables[K]>): Promise<void>;
  /** Deletes matching rows. `where` is required so a table is never emptied by accident. */
  remove<K extends Table>(table: K, where: NonNullable<Query<Tables[K]>["where"]>): Promise<void>;
  /** Adds one to a named counter and returns the new value. Atomic. */
  bump(id: string): Promise<number>;
  counters(ids: string[]): Promise<Record<string, number>>;
}
