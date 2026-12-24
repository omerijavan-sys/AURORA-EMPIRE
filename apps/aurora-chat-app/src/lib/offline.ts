// Works without a connection: keeps your profile, chat list and recent messages on this device,
// and queues messages you send while offline so they go out when the connection is back.
import type { Conversation, Message, Profile, SendInput } from "./types";

const PREFIX = "aurora-cache-";
const ME = PREFIX + "me";
const CHATS = PREFIX + "chats";
const msgsKey = (conv: string) => `${PREFIX}msgs-${conv}`;
const KEEP_MESSAGES = 80;
const KEEP_CHATS = 40;

const read = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the cache is optional */
  }
};

export const cache = {
  me: () => read<Profile>(ME),
  saveMe: (p: Profile) => write(ME, p),
  chats: () => read<Conversation[]>(CHATS),
  saveChats: (list: Conversation[]) => write(CHATS, list.slice(0, KEEP_CHATS)),
  messages: (conv: string) => read<Message[]>(msgsKey(conv)),
  saveMessages(conv: string, list: Message[]) {
    const keep = list
      .filter((m) => !m.pending && !m.id.startsWith("tmp-") && !m.media_meta.view_once)
      .slice(-KEEP_MESSAGES)
      .map(({ localUrl: _u, ...m }) => m);
    write(msgsKey(conv), keep);
  },
  /** Removes saved copies of chats; messages still waiting to send are kept. */
  clearCopies() {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  },
  clear() {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
    void outbox.clear();
  },
};

/** True when an error looks like "no connection" rather than a refusal from the server. */
export const isOffline = (e: unknown) =>
  !navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|fetch failed|timeout/i.test(String((e as Error)?.message ?? e));

export interface Queued {
  id: string;
  conv: string;
  input: SendInput;
  created_at: string;
}

const DB = "aurora-outbox";
const STORE = "queue";
let dbp: Promise<IDBDatabase> | null = null;
const db = () =>
  (dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const d = await db();
  return new Promise((ok, no) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
};

export const outbox = {
  add: (q: Queued) => run("readwrite", (s) => s.put(q)).catch(() => undefined),
  remove: (id: string) => run("readwrite", (s) => s.delete(id)).catch(() => undefined),
  clear: () => run("readwrite", (s) => s.clear()).catch(() => undefined),
  async list(conv?: string): Promise<Queued[]> {
    const all = await run<Queued[]>("readonly", (s) => s.getAll()).catch(() => [] as Queued[]);
    return all.filter((q) => !conv || q.conv === conv).sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
};

/** Fired on window when a queued message reaches the server. */
export const SENT_EVENT = "aurora-outbox-sent";
export interface SentDetail {
  tmp: string;
  saved: Message;
}

let flushing = false;
/** Sends queued messages in order. Stops at the first one that still can't go. */
export async function flushOutbox(send: (conv: string, input: SendInput) => Promise<Message>): Promise<void> {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (const q of await outbox.list()) {
      try {
        const saved = await send(q.conv, q.input);
        await outbox.remove(q.id);
        window.dispatchEvent(new CustomEvent<SentDetail>(SENT_EVENT, { detail: { tmp: q.id, saved } }));
      } catch (e) {
        if (isOffline(e)) break;
        await outbox.remove(q.id); // the server refused it; retrying won't help
        window.dispatchEvent(new CustomEvent(SENT_EVENT + "-failed", { detail: { tmp: q.id, error: (e as Error).message } }));
      }
    }
  } finally {
    flushing = false;
  }
}
