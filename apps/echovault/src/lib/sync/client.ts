"use client";

// Optional cross-device sync of text summaries (title, transcript text, study notes; never audio), end-to-end
// encrypted with a key derived from the user's sync code. Uses /api/sync on Cloudflare Pages + D1.

import { useSyncExternalStore } from "react";
import { vault } from "../vault/db.ts";
import type { Session } from "../vault/types.ts";
import { MAX_CIPHERTEXT, deriveSyncKeys, newSyncCode, normalizeSyncCode, openItem, sealItem, type SyncKeys } from "./crypto.ts";

const KEY = "echovault.sync.v1";
const TOMBSTONES = "echovault.sync.tombstones";
const base = () => process.env.NEXT_PUBLIC_BASE_PATH ?? "";

interface SyncSettings {
  code: string;
  cursor: number;
  lastSyncAt?: number;
}

export type SyncState =
  | { state: "off" }
  | { state: "idle"; code: string; lastSyncAt?: number; message?: string }
  | { state: "syncing"; code: string }
  | { state: "error"; code: string; message: string; lastSyncAt?: number };

/** What travels (encrypted) for each session: everything except the audio. */
type SyncedSession = Omit<Session, "hasAudio" | "progress" | "error" | "syncedAt" | "share"> & { share?: Omit<NonNullable<Session["share"]>, "deleteToken"> };

function load(): SyncSettings | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as SyncSettings | null;
    return s && normalizeSyncCode(s.code) ? s : null;
  } catch {
    return null;
  }
}

function save(s: SyncSettings | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {}
}

let state: SyncState = { state: "off" };
let initialised = false;
const listeners = new Set<() => void>();
function setState(s: SyncState) {
  state = s;
  listeners.forEach((l) => l());
}

function init() {
  if (initialised || typeof window === "undefined") return;
  initialised = true;
  const s = load();
  if (s) state = { state: "idle", code: s.code, lastSyncAt: s.lastSyncAt };
}

export function recordDeletion(id: string) {
  if (!load()) return;
  try {
    const list = JSON.parse(localStorage.getItem(TOMBSTONES) ?? "[]") as { id: string; at: number }[];
    localStorage.setItem(TOMBSTONES, JSON.stringify([...list.filter((t) => t.id !== id), { id, at: Date.now() }].slice(-500)));
  } catch {}
}

function toSynced(s: Session): SyncedSession {
  const { hasAudio: _a, progress: _p, error: _e, syncedAt: _s, share, ...rest } = s;
  const out: SyncedSession = { ...rest };
  if (share) {
    const { deleteToken: _t, ...pub } = share;
    out.share = pub;
  }
  return out;
}

async function post(body: unknown) {
  const res = await fetch(`${base()}/api/sync`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok || !json) throw new Error(json?.error ?? (res.status === 404 || res.status === 405 ? "Sync needs the Cloudflare deployment (no /api here)." : "Sync failed"));
}

async function push(keys: SyncKeys) {
  const pending = vault.list().filter((s) => s.status === "done" && (!s.syncedAt || s.syncedAt < s.updatedAt));
  let tombstones: { id: string; at: number }[] = [];
  try {
    tombstones = JSON.parse(localStorage.getItem(TOMBSTONES) ?? "[]");
  } catch {}

  const items: { id: string; ciphertext: string; updatedAt: number; deleted?: boolean; session?: Session }[] = [];
  for (const s of pending) {
    let ciphertext = await sealItem(keys.key, toSynced(s));
    // Very long transcripts: sync the notes and drop the full transcript rather than fail.
    if (ciphertext.length > MAX_CIPHERTEXT) ciphertext = await sealItem(keys.key, { ...toSynced(s), segments: [] });
    if (ciphertext.length > MAX_CIPHERTEXT) continue;
    items.push({ id: s.id, ciphertext, updatedAt: s.updatedAt, session: s });
  }
  for (const t of tombstones) items.push({ id: t.id, ciphertext: "", updatedAt: t.at, deleted: true });

  for (let i = 0; i < items.length; i += 10) {
    const batch = items.slice(i, i + 10);
    await post({ vault: keys.vaultId, items: batch.map(({ session: _s, ...it }) => it) });
    for (const it of batch) if (it.session) await vault.update(it.id, { syncedAt: it.updatedAt }, { keepUpdatedAt: true });
  }
  try {
    localStorage.removeItem(TOMBSTONES);
  } catch {}
}

async function pull(keys: SyncKeys, settings: SyncSettings): Promise<number> {
  let cursor = settings.cursor;
  let received = 0;
  for (let page = 0; page < 50; page++) {
    const res = await fetch(`${base()}/api/sync?vault=${keys.vaultId}&cursor=${cursor}`);
    const body = (await res.json().catch(() => null)) as {
      items?: { id: string; ciphertext: string; updatedAt: number; deleted: boolean }[];
      cursor?: number;
      more?: boolean;
      error?: string;
    } | null;
    if (!res.ok || !body?.items) throw new Error(body?.error ?? (res.status === 404 ? "Sync needs the Cloudflare deployment (no /api here)." : "Sync failed"));
    for (const it of body.items) {
      if (it.deleted) {
        const local = vault.get(it.id);
        if (local && local.updatedAt <= it.updatedAt) await vault.remove(it.id);
        continue;
      }
      try {
        const remote = await openItem<SyncedSession>(keys.key, it.ciphertext);
        await vault.upsertFromSync({ ...remote, hasAudio: false, source: "synced", syncedAt: remote.updatedAt });
        received++;
      } catch {
        // Not decryptable with this code (corrupt or foreign row): skip it.
      }
    }
    cursor = body.cursor ?? cursor;
    if (!body.more) break;
  }
  save({ ...settings, cursor });
  return received;
}

export const sync = {
  /** Turns sync on with a new code, or joins an existing vault when a code from another device is given. */
  async enable(code?: string) {
    const normal = code ? normalizeSyncCode(code) : newSyncCode();
    if (!normal) throw new Error("That sync code doesn't look right. It has 24 letters and numbers.");
    save({ code: normal, cursor: 0 });
    // Everything local should be uploaded to the (possibly new) vault.
    for (const s of vault.list()) if (s.syncedAt) await vault.update(s.id, { syncedAt: undefined }, { keepUpdatedAt: true });
    setState({ state: "idle", code: normal });
    await sync.now();
  },
  disable() {
    save(null);
    try {
      localStorage.removeItem(TOMBSTONES);
    } catch {}
    setState({ state: "off" });
  },
  async now() {
    const settings = load();
    if (!settings) return;
    setState({ state: "syncing", code: settings.code });
    try {
      const keys = await deriveSyncKeys(settings.code);
      await push(keys);
      const received = await pull(keys, settings);
      const lastSyncAt = Date.now();
      save({ ...(load() ?? settings), lastSyncAt });
      setState({ state: "idle", code: settings.code, lastSyncAt, message: received ? `${received} note${received === 1 ? "" : "s"} received` : "Up to date" });
    } catch (err) {
      setState({ state: "error", code: settings.code, message: (err as Error).message, lastSyncAt: settings.lastSyncAt });
    }
  },
};

function subscribe(l: () => void) {
  init();
  listeners.add(l);
  return () => listeners.delete(l);
}

const OFF: SyncState = { state: "off" };
export function useSync(): SyncState {
  return useSyncExternalStore(subscribe, () => (init(), state), () => OFF);
}
