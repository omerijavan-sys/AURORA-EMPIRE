"use client";

// Local Encrypted Vault. Three IndexedDB object stores:
//   docs    → { id, data } where data = AES-GCM(JSON DocRecord): title, OCR text, analysis, expense, thumbnail
//   images  → { id: "<pageId>:<slot>", data } where data = AES-GCM(JPEG/PNG bytes) for the original and processed page
//   keys    → the device data key (a CryptoKey) or, with a passcode, that key wrapped by PBKDF2
// Records are decrypted once into memory so lists and search never wait on IndexedDB.
//
// Fallback: where IndexedDB is unavailable (some private-browsing modes), text records go to localStorage and page
// images stay in memory until the tab closes. The app says so in a banner.

import { useSyncExternalStore } from "react";
import { newDataKey, sealJson, seal, unseal, unsealJson, unwrapDataKey, wrapDataKey, type WrappedKey } from "./crypto.ts";
import type { DocRecord, ImageSlot } from "./types.ts";

const DB_NAME = "snapdoc";
const DB_VERSION = 1;
const LS_DOCS = "snapdoc.fallback.docs";

type Backend = "indexeddb" | "localstorage";
export type VaultStatus = "loading" | "locked" | "ready" | "error";

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB is unavailable"));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("docs")) db.createObjectStore("docs", { keyPath: "id" });
      if (!db.objectStoreNames.contains("images")) db.createObjectStore("images", { keyPath: "id" });
      if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB is unavailable"));
    req.onblocked = () => reject(new Error("Close other SnapDoc tabs and reload"));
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

// ---------- state ----------

const EMPTY: DocRecord[] = [];
let docs: DocRecord[] = EMPTY;
let status: VaultStatus = "loading";
let backend: Backend = "indexeddb";
let errorMsg: string | null = null;
let hasPasscode = false;
let key: CryptoKey | null = null;
let started = false;
const memImages = new Map<string, Blob>();
const listeners = new Set<() => void>();
interface Snapshot {
  docs: DocRecord[];
  status: VaultStatus;
  backend: Backend;
  error: string | null;
  hasPasscode: boolean;
}
let snapshot: Snapshot = { docs, status, backend, error: errorMsg, hasPasscode };

function emit() {
  snapshot = { docs, status, backend, error: errorMsg, hasPasscode };
  listeners.forEach((l) => l());
}

function setAll(next: DocRecord[]) {
  docs = [...next].sort((a, b) => b.createdAt - a.createdAt);
  emit();
}

async function loadDocs() {
  if (backend === "localstorage") {
    try {
      setAll(JSON.parse(localStorage.getItem(LS_DOCS) ?? "[]") as DocRecord[]);
    } catch {
      setAll([]);
    }
    return;
  }
  const rows = (await tx<{ id: string; data: Uint8Array }[]>(["docs"], "readonly", (t) => t.objectStore("docs").getAll())) ?? [];
  const out: DocRecord[] = [];
  for (const r of rows) {
    try {
      const d = await unsealJson<DocRecord>(key!, new Uint8Array(r.data));
      // A tab closed mid-OCR leaves "running" behind; show it as ready to retry instead.
      out.push(d.ocr === "running" ? { ...d, ocr: "none" } : d);
    } catch {
      // Unreadable with this key: skip rather than break the vault.
    }
  }
  setAll(out);
}

async function start() {
  if (started) return;
  started = true;
  try {
    await openDb();
    const row = await tx<{ id: string; key?: CryptoKey; wrapped?: WrappedKey }>(["keys"], "readonly", (t) => t.objectStore("keys").get("data"));
    if (row?.wrapped) {
      hasPasscode = true;
      status = "locked";
      emit();
      return;
    }
    if (row?.key) key = row.key;
    else {
      key = await newDataKey();
      await tx(["keys"], "readwrite", (t) => void t.objectStore("keys").put({ id: "data", key }));
    }
    await loadDocs();
    status = "ready";
    emit();
  } catch (err) {
    // No IndexedDB here: fall back to localStorage for text and memory for images.
    backend = "localstorage";
    errorMsg = (err as Error).message;
    await loadDocs();
    status = "ready";
    emit();
  }
}

function persistFallback() {
  try {
    localStorage.setItem(LS_DOCS, JSON.stringify(docs.map(({ thumb: _t, ...d }) => d)));
  } catch {
    errorMsg = "This browser's storage is full. Export your documents.";
  }
}

async function writeDoc(d: DocRecord) {
  if (backend === "localstorage") return persistFallback();
  const data = await sealJson(key!, d);
  await tx(["docs"], "readwrite", (t) => void t.objectStore("docs").put({ id: d.id, data }));
}

// ---------- API ----------

export const vault = {
  list: () => docs,
  get: (id: string) => docs.find((d) => d.id === id),
  status: () => status,
  backend: () => backend,

  async save(d: DocRecord) {
    await start();
    setAll([d, ...docs.filter((x) => x.id !== d.id)]);
    await writeDoc(d);
  },

  /** Merges a patch. `keepUpdatedAt` saves bookkeeping (like syncedAt) without marking the doc as edited. */
  async update(id: string, patch: Partial<DocRecord>, opts: { keepUpdatedAt?: boolean } = {}) {
    const cur = docs.find((d) => d.id === id);
    if (!cur) return;
    const next: DocRecord = { ...cur, ...patch, updatedAt: opts.keepUpdatedAt ? cur.updatedAt : Date.now() };
    docs = docs.map((d) => (d.id === id ? next : d));
    emit();
    await writeDoc(next);
  },

  /** Writes a document that came from sync, keeping this device's images and page edits when it has them. */
  async upsertFromSync(remote: DocRecord) {
    await start();
    const cur = docs.find((d) => d.id === remote.id);
    if (cur && cur.updatedAt >= remote.updatedAt) return;
    const next: DocRecord = cur
      ? { ...remote, pages: remote.pages.map((p) => ({ ...p, words: cur.pages.find((c) => c.id === p.id)?.words })), thumb: cur.thumb, remote: cur.remote, signature: cur.signature, stamps: cur.stamps }
      : { ...remote, remote: true };
    setAll([next, ...docs.filter((d) => d.id !== next.id)]);
    await writeDoc(next);
  },

  async remove(id: string) {
    const d = docs.find((x) => x.id === id);
    setAll(docs.filter((x) => x.id !== id));
    const imageIds = (d?.pages ?? []).flatMap((p) => [`${p.id}:original`, `${p.id}:processed`]);
    imageIds.forEach((k) => memImages.delete(k));
    if (backend === "localstorage") return persistFallback();
    await tx(["docs", "images"], "readwrite", (t) => {
      t.objectStore("docs").delete(id);
      for (const k of imageIds) t.objectStore("images").delete(k);
    });
  },

  async putImage(pageId: string, slot: ImageSlot, blob: Blob) {
    const id = `${pageId}:${slot}`;
    if (backend === "localstorage") {
      memImages.set(id, blob);
      return;
    }
    const data = await seal(key!, new Uint8Array(await blob.arrayBuffer()));
    await tx(["images"], "readwrite", (t) => void t.objectStore("images").put({ id, data, type: blob.type }));
  },

  async getImage(pageId: string, slot: ImageSlot): Promise<Blob | null> {
    const id = `${pageId}:${slot}`;
    if (backend === "localstorage") return memImages.get(id) ?? null;
    const row = await tx<{ id: string; data: Uint8Array; type: string } | undefined>(["images"], "readonly", (t) => t.objectStore("images").get(id));
    if (!row) return null;
    const plain = await unseal(key!, new Uint8Array(row.data));
    return new Blob([plain as BlobPart], { type: row.type });
  },

  async deleteImages(pageIds: string[]) {
    for (const p of pageIds) {
      memImages.delete(`${p}:original`);
      memImages.delete(`${p}:processed`);
    }
    if (backend === "localstorage") return;
    await tx(["images"], "readwrite", (t) => {
      for (const p of pageIds) {
        t.objectStore("images").delete(`${p}:original`);
        t.objectStore("images").delete(`${p}:processed`);
      }
    });
  },

  // ---------- passcode lock ----------

  async unlock(passcode: string) {
    const row = await tx<{ id: string; wrapped?: WrappedKey }>(["keys"], "readonly", (t) => t.objectStore("keys").get("data"));
    if (!row?.wrapped) throw new Error("No passcode set");
    key = await unwrapDataKey(row.wrapped, passcode);
    await loadDocs();
    status = "ready";
    emit();
  },

  lock() {
    if (!hasPasscode) return;
    key = null;
    docs = EMPTY;
    status = "locked";
    emit();
  },

  /** Sets or changes the passcode. The data key stays the same, so nothing has to be re-encrypted. */
  async setPasscode(passcode: string) {
    if (backend !== "indexeddb" || !key) throw new Error("The vault must be open");
    if (passcode.length < 4) throw new Error("Use at least 4 characters");
    const wrapped = await wrapDataKey(key, passcode);
    await tx(["keys"], "readwrite", (t) => void t.objectStore("keys").put({ id: "data", wrapped }));
    hasPasscode = true;
    emit();
  },

  async removePasscode() {
    if (!key) throw new Error("Unlock first");
    await tx(["keys"], "readwrite", (t) => void t.objectStore("keys").put({ id: "data", key }));
    hasPasscode = false;
    emit();
  },

  async usage(): Promise<{ used: number; quota: number } | null> {
    try {
      const est = await navigator.storage?.estimate?.();
      return est ? { used: est.usage ?? 0, quota: est.quota ?? 0 } : null;
    } catch {
      return null;
    }
  },

  async persist(): Promise<boolean> {
    try {
      return (await navigator.storage?.persisted?.()) || ((await navigator.storage?.persist?.()) ?? false);
    } catch {
      return false;
    }
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  void start();
  return () => listeners.delete(l);
}

const SERVER: Snapshot = { docs: EMPTY, status: "loading", backend: "indexeddb", error: null, hasPasscode: false };

export function useVault() {
  return useSyncExternalStore(subscribe, () => snapshot, () => SERVER);
}

export function useDocs(): DocRecord[] {
  return useVault().docs;
}

export function useDoc(id: string | null): DocRecord | undefined {
  const all = useDocs();
  return id ? all.find((d) => d.id === id) : undefined;
}
