"use client";

// Optional cross-device sync of text-only document records (title, OCR text, receipt/contract analysis, expense).
// Never images, thumbnails, signatures or OCR word boxes. Records are end-to-end encrypted with a key derived from the
// user's sync code and stored by /api/docs on Cloudflare Pages + D1.
//
// Automatic fallback: when /api/docs can't be reached (offline, or a static host without the API) nothing is lost.
// Every record stays in the local vault, unsynced changes and deletions wait in localStorage, and the next sync
// (on open, when the browser comes back online, or by hand) sends them.

import { useSyncExternalStore } from "react";
import { vault } from "../vault/db.ts";
import type { DocRecord, SyncedDoc } from "../vault/types.ts";
import { MAX_CIPHERTEXT, deriveSyncKeys, newSyncCode, normalizeSyncCode, openItem, sealItem, type SyncKeys } from "./crypto.ts";

const KEY = "snapdoc.sync.v1";
const TOMBSTONES = "snapdoc.sync.tombstones";
// Same-origin /api/docs on Cloudflare Pages. A copy hosted elsewhere (the AURORA EMPIRE site) can be built with
// NEXT_PUBLIC_SYNC_API=https://<project>.pages.dev to sync through the Pages deployment (CORS-allowed there).
const base = () => (process.env.NEXT_PUBLIC_SYNC_API ?? process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");

interface SyncSettings {
  code: string;
  cursor: number;
  lastSyncAt?: number;
}

export type SyncState =
  | { state: "off" }
  | { state: "idle"; code: string; lastSyncAt?: number; message?: string }
  | { state: "syncing"; code: string }
  | { state: "offline"; code: string; message: string; pending: number; lastSyncAt?: number };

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

function tombstones(): { id: string; at: number }[] {
  try {
    return JSON.parse(localStorage.getItem(TOMBSTONES) ?? "[]");
  } catch {
    return [];
  }
}

export function recordDeletion(id: string) {
  if (!load()) return;
  try {
    localStorage.setItem(TOMBSTONES, JSON.stringify([...tombstones().filter((t) => t.id !== id), { id, at: Date.now() }].slice(-1000)));
  } catch {}
}

/** Strips everything that isn't text: thumbnails, OCR word boxes, signature strokes. */
export function toSynced(d: DocRecord): SyncedDoc {
  const { thumb: _t, syncedAt: _s, remote: _r, signature: _sig, stamps: _st, pages, ...rest } = d;
  return { ...rest, pages: pages.map(({ words: _w, ...p }) => p) };
}

const pendingDocs = () => vault.list().filter((d) => d.ocr !== "running" && (!d.syncedAt || d.syncedAt < d.updatedAt));

class Unreachable extends Error {}

async function call(input: string, init?: RequestInit) {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch {
    throw new Unreachable("You're offline. Changes are kept on this device and sync later.");
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status === 404 || res.status === 405 || res.status === 501 || !json) throw new Unreachable("Cloud sync isn't available on this copy of SnapDoc. Your documents stay on this device.");
  if (!res.ok || !json) throw new Error((json?.error as string) ?? `Sync failed (${res.status})`);
  return json;
}

async function push(keys: SyncKeys) {
  const items: { id: string; ciphertext: string; updatedAt: number; deleted?: boolean; doc?: DocRecord }[] = [];
  for (const d of pendingDocs()) {
    let ciphertext = await sealItem(keys.key, toSynced(d));
    // Very long documents: sync the analysis and a shortened text rather than fail.
    if (ciphertext.length > MAX_CIPHERTEXT) ciphertext = await sealItem(keys.key, { ...toSynced(d), text: d.text.slice(0, 40_000), pages: d.pages.map(({ words: _w, text: _x, ...p }) => p) });
    if (ciphertext.length > MAX_CIPHERTEXT) continue;
    items.push({ id: d.id, ciphertext, updatedAt: d.updatedAt, doc: d });
  }
  for (const t of tombstones()) items.push({ id: t.id, ciphertext: "", updatedAt: t.at, deleted: true });

  for (let i = 0; i < items.length; i += 10) {
    const batch = items.slice(i, i + 10);
    await call(`${base()}/api/docs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault: keys.vaultId, items: batch.map(({ doc: _d, ...it }) => it) }) });
    for (const it of batch) if (it.doc) await vault.update(it.id, { syncedAt: it.updatedAt }, { keepUpdatedAt: true });
    const sent = new Set(batch.filter((b) => b.deleted).map((b) => b.id));
    try {
      localStorage.setItem(TOMBSTONES, JSON.stringify(tombstones().filter((t) => !sent.has(t.id))));
    } catch {}
  }
}

async function pull(keys: SyncKeys, settings: SyncSettings): Promise<number> {
  let cursor = settings.cursor;
  let received = 0;
  for (let page = 0; page < 50; page++) {
    const body = (await call(`${base()}/api/docs?vault=${keys.vaultId}&cursor=${cursor}`)) as {
      items?: { id: string; ciphertext: string; updatedAt: number; deleted: boolean }[];
      cursor?: number;
      more?: boolean;
    };
    for (const it of body.items ?? []) {
      if (it.deleted) {
        const local = vault.get(it.id);
        if (local && local.updatedAt <= it.updatedAt) await vault.remove(it.id);
        continue;
      }
      try {
        const remote = await openItem<SyncedDoc>(keys.key, it.ciphertext);
        await vault.upsertFromSync({ ...remote, syncedAt: remote.updatedAt });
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
    for (const d of vault.list()) if (d.syncedAt) await vault.update(d.id, { syncedAt: undefined }, { keepUpdatedAt: true });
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
    if (!settings || state.state === "syncing") return;
    setState({ state: "syncing", code: settings.code });
    try {
      const keys = await deriveSyncKeys(settings.code);
      await push(keys);
      const received = await pull(keys, load() ?? settings);
      const lastSyncAt = Date.now();
      save({ ...(load() ?? settings), lastSyncAt });
      setState({ state: "idle", code: settings.code, lastSyncAt, message: received ? `${received} document${received === 1 ? "" : "s"} received` : "Up to date" });
    } catch (err) {
      setState({
        state: "offline",
        code: settings.code,
        message: (err as Error).message,
        pending: pendingDocs().length + tombstones().length,
        lastSyncAt: settings.lastSyncAt,
      });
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
