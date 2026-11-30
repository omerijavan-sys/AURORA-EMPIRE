/** The example inbox. It lives only on this phone and every screen labels it as an example. */
import { EXAMPLES } from "../content/confessions";
import { allClues } from "../content/hints";
import { isUnlocked } from "../drops";
import { crushTitle, INVITES_PER_OPEN } from "../stats";
import type { Inbox, InboxNote } from "../types";
import { load, save } from "./storage";

export interface DemoState {
  invites: number;
  opened: string[];
  removed: string[];
  startedAt: number;
}

const fresh = (): DemoState => ({ invites: 1, opened: [], removed: [], startedAt: Date.now() });

export const demoState = () => load<DemoState | null>("demo", null) ?? fresh();

const TOWNS = ["Kisumu", "Nairobi", "Eldoret", "Nakuru", "Mombasa", "Thika"];
const LETTERS = ["M", "J", "A", "K", "S", "B", "W", "N"];
const MINUTES = [2, 14, 33, 58, 95, 150, 240, 380, 600, 900, 1300, 1700];

/** Twelve pretend admirers, picked from the sample confessions. */
function notes(state: DemoState) {
  const clues = allClues(false);
  return MINUTES.map((minutes, i) => ({
    id: `demo-${i + 1}`,
    createdAt: state.startedAt - minutes * 60_000,
    text: EXAMPLES[(i * 11) % EXAMPLES.length][1],
    name: i % 3 === 0 ? `${LETTERS[i % LETTERS.length]}. (example)` : null,
    hints: {
      letter: i % 4 === 3 ? null : LETTERS[i % LETTERS.length],
      town: i % 3 === 2 ? null : TOWNS[i % TOWNS.length],
      clue: clues[(i * 5 + 4) % clues.length],
    },
  }));
}

export function demoInbox(state: DemoState = demoState(), now: number = Date.now()): Inbox {
  const all = notes(state);
  const list: InboxNote[] = all
    .filter((n) => !state.removed.includes(n.id))
    .map((n) => {
      const base = { id: n.id, createdAt: n.createdAt, hints: n.hints, hasName: n.name !== null };
      return state.opened.includes(n.id)
        ? { ...base, locked: false as const, text: n.text, name: n.name }
        : { ...base, locked: true as const, lines: Math.max(1, Math.min(4, Math.ceil(n.text.length / 34))) };
    });
  return {
    handle: "yourname",
    town: null,
    paused: false,
    stats: {
      notes: list.length,
      admirers: list.length,
      invites: state.invites,
      views: isUnlocked("views", now) ? 214 : null,
      level: 87,
      title: crushTitle(87),
      credits: Math.max(0, Math.floor(state.invites / INVITES_PER_OPEN) - state.opened.length),
      progress: state.invites % INVITES_PER_OPEN,
    },
    notes: list,
    activity: [
      { kind: "note", at: all[0].createdAt, town: "Kisumu" },
      { kind: "invite", at: all[1].createdAt, town: null },
    ],
  };
}

function change(update: (s: DemoState) => void): DemoState {
  const state = demoState();
  update(state);
  save("demo", state);
  return state;
}

export const demo = {
  load: async () => {
    const state = demoState();
    save("demo", state);
    return demoInbox(state);
  },
  addFriend: () => change((s) => void (s.invites += 1)),
  reset: () => save("demo", fresh()),
  open: async (noteId: string) => {
    const inbox = demoInbox(
      change((s) => {
        if (s.opened.includes(noteId)) return;
        if (s.opened.length >= Math.floor(s.invites / INVITES_PER_OPEN)) throw new Error("Add pretend friends first.");
        s.opened.push(noteId);
      }),
    );
    return inbox.notes.find((n) => n.id === noteId)!;
  },
  remove: async (noteId: string) => change((s) => void s.removed.push(noteId)),
};
