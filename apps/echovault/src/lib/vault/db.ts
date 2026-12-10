"use client";

// Offline Vault: every session lives in this browser's IndexedDB. Two object stores:
//   sessions → metadata, transcript and study notes (small, loaded into memory for instant search)
//   audio    → the original recording or file (loaded only when a session is opened)

import { useSyncExternalStore } from "react";
import type { Session } from "./types.ts";

const DB_NAME = "echovault";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("sessions")) db.createObjectStore("sessions", { keyPath: "id" }).createIndex("createdAt", "createdAt");
      if (!db.objectStoreNames.contains("audio")) db.createObjectStore("audio", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB is unavailable (private mode?)"));
    req.onblocked = () => reject(new Error("Close other EchoVault tabs and reload"));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function tx<T>(stores: string[], mode: IDBTransactionMode, run: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(stores, mode);
        let result: T | undefined;
        const req = run(t);
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error ?? new Error("Storage is full"));
      }),
  );
}

// ---------- in-memory mirror, so lists and search never wait on IndexedDB ----------

const EMPTY: Session[] = [];
let sessions: Session[] = EMPTY;
let loadPromise: Promise<void> | null = null;
let hydrated = false;
let loadError: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function setAll(next: Session[]) {
  sessions = [...next].sort((a, b) => b.createdAt - a.createdAt);
  emit();
}

function ensureLoaded(): Promise<void> {
  loadPromise ??= (async () => {
    try {
      const all = (await tx<Session[]>(["sessions"], "readonly", (t) => t.objectStore("sessions").getAll())) ?? [];
      hydrated = true;
      // A tab closed mid-transcription leaves "transcribing" behind; show it as resumable instead.
      setAll(all.map((s) => (s.status === "transcribing" ? { ...s, status: "new", progress: undefined } : s)));
    } catch (err) {
      hydrated = true;
      loadError = (err as Error).message;
      emit();
    }
  })();
  return loadPromise;
}

export const vault = {
  list: () => sessions,
  get: (id: string) => sessions.find((s) => s.id === id),

  async create(session: Session, audio?: Blob) {
    await ensureLoaded();
    await tx(["sessions", "audio"], "readwrite", (t) => {
      t.objectStore("sessions").put(session);
      if (audio) t.objectStore("audio").put({ id: session.id, blob: audio });
    });
    setAll([session, ...sessions.filter((s) => s.id !== session.id)]);
  },

  /**
   * Merges a patch and persists it. `persist: false` keeps a patch in memory only; `keepUpdatedAt` saves bookkeeping
   * (like syncedAt) without marking the session as edited.
   */
  async update(id: string, patch: Partial<Session>, opts: { persist?: boolean; keepUpdatedAt?: boolean } = {}) {
    const cur = sessions.find((s) => s.id === id);
    if (!cur) return;
    const next: Session = { ...cur, ...patch, updatedAt: opts.persist === false || opts.keepUpdatedAt ? cur.updatedAt : Date.now() };
    sessions = sessions.map((s) => (s.id === id ? next : s));
    emit();
    if (opts.persist !== false) await tx(["sessions"], "readwrite", (t) => void t.objectStore("sessions").put(next));
  },

  /** Writes a session that came from sync, keeping local audio if this device has it. */
  async upsertFromSync(remote: Session) {
    await ensureLoaded();
    const cur = sessions.find((s) => s.id === remote.id);
    if (cur && cur.updatedAt >= remote.updatedAt) return;
    const next: Session = cur ? { ...remote, hasAudio: cur.hasAudio, source: cur.source, share: remote.share ?? cur.share } : remote;
    await tx(["sessions"], "readwrite", (t) => void t.objectStore("sessions").put(next));
    setAll([next, ...sessions.filter((s) => s.id !== next.id)]);
  },

  async remove(id: string) {
    await tx(["sessions", "audio"], "readwrite", (t) => {
      t.objectStore("sessions").delete(id);
      t.objectStore("audio").delete(id);
    });
    setAll(sessions.filter((s) => s.id !== id));
  },

  async audio(id: string): Promise<Blob | null> {
    const row = await tx<{ id: string; blob: Blob } | undefined>(["audio"], "readonly", (t) => t.objectStore("audio").get(id));
    return row?.blob ?? null;
  },

  /** Rough storage report for the vault header. */
  async usage(): Promise<{ used: number; quota: number } | null> {
    try {
      const est = await navigator.storage?.estimate?.();
      return est ? { used: est.usage ?? 0, quota: est.quota ?? 0 } : null;
    } catch {
      return null;
    }
  },

  /** Ask the browser not to evict the vault under storage pressure. */
  async persist(): Promise<boolean> {
    try {
      return (await navigator.storage?.persisted?.()) || ((await navigator.storage?.persist?.()) ?? false);
    } catch {
      return false;
    }
  },

  error: () => loadError,
};

function subscribe(l: () => void) {
  listeners.add(l);
  void ensureLoaded();
  return () => listeners.delete(l);
}

export function useSessions(): Session[] {
  return useSyncExternalStore(subscribe, () => sessions, () => EMPTY);
}

export function useSession(id: string | null): Session | undefined {
  const all = useSessions();
  return id ? all.find((s) => s.id === id) : undefined;
}

export function useVaultReady(): { ready: boolean; error: string | null } {
  useSessions();
  return { ready: hydrated, error: loadError };
}
