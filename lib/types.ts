/** Shapes shared by the server and the browser. */

export type Mood = "sweet" | "funny" | "dramatic" | "bold";

export interface Profile {
  handle: string;
  paused: boolean;
}

export interface Hints {
  /** First letter of the sender's name, only if they chose to share it. */
  letter: string | null;
  /** Town, picked from a fixed list. Never anything more precise. */
  town: string | null;
  /** One clue picked from the fixed list. */
  clue: string | null;
}

export type InboxNote =
  | { id: string; createdAt: number; locked: true; hints: Hints; hasName: boolean; lines: number }
  | { id: string; createdAt: number; locked: false; hints: Hints; hasName: boolean; text: string; name: string | null };

export interface Activity {
  kind: "note" | "invite";
  at: number;
  town: string | null;
}

export interface InboxStats {
  notes: number;
  admirers: number;
  invites: number;
  /** Null until the "link views" drop has unlocked. */
  views: number | null;
  level: number;
  title: string;
  /** Notes that can be opened right now. */
  credits: number;
  /** Invites counted toward the next opening, 0 to 2. */
  progress: number;
}

export interface Inbox {
  handle: string;
  town: string | null;
  paused: boolean;
  stats: InboxStats;
  notes: InboxNote[];
  activity: Activity[];
}

export interface WallPost {
  id: string;
  text: string;
  town: string | null;
  mood: Mood;
  createdAt: number;
  likes: number;
  aboutMe: number;
  /** True for sample posts written by the app. They are always labelled. */
  example: boolean;
}

export type WallSort = "new" | "loved" | "about";

export interface WallPage {
  posts: WallPost[];
  next: number | null;
}

export interface Pulse {
  notesToday: number;
  lastNoteAt: number | null;
  lastTown: string | null;
}
