"use client";

import { useSyncExternalStore } from "react";
import { parseReceipt, type ProofReceipt } from "./crypto";

// My Vault: signed receipts kept in this browser's localStorage. The media itself is never stored or uploaded,
// only its receipt plus (for photos) a tiny preview thumbnail.

const KEY = "veripulse.vault.v1";
const MAX_ENTRIES = 300;

export interface VaultEntry {
  receipt: ProofReceipt;
  savedAt: number;
  thumbnail?: string;
  published?: { url: string; source: "cloud" | "local"; at: number };
}

const EMPTY: VaultEntry[] = [];
let cache: VaultEntry[] | null = null;
const listeners = new Set<() => void>();

function read(): VaultEntry[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    cache = Array.isArray(raw)
      ? raw.flatMap((e: Partial<VaultEntry>) => {
          try {
            return [{ receipt: parseReceipt(e.receipt), savedAt: Number(e.savedAt) || 0, thumbnail: e.thumbnail, published: e.published }];
          } catch {
            return [];
          }
        })
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(entries: VaultEntry[]) {
  let list = entries.slice(0, MAX_ENTRIES);
  // If storage is full, drop thumbnails, then the oldest proofs, until it fits.
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      break;
    } catch {
      const withThumb = list.findLastIndex((e) => e.thumbnail);
      if (withThumb >= 0) list = list.map((e, i) => (i === withThumb ? { ...e, thumbnail: undefined } : e));
      else if (list.length > 1) list = list.slice(0, -1);
      else break;
    }
  }
  cache = list;
  listeners.forEach((l) => l());
}

export const vault = {
  list: read,
  add(receipt: ProofReceipt, thumbnail?: string) {
    write([{ receipt, savedAt: Date.now(), thumbnail }, ...read().filter((e) => e.receipt.payload.proofId !== receipt.payload.proofId)]);
  },
  setPublished(proofId: string, published: NonNullable<VaultEntry["published"]>) {
    write(read().map((e) => (e.receipt.payload.proofId === proofId ? { ...e, published } : e)));
  },
  remove(proofId: string) {
    write(read().filter((e) => e.receipt.payload.proofId !== proofId));
  },
  clear() {
    write([]);
  },
  findByHash(sha256: string): VaultEntry | undefined {
    return read().find((e) => e.receipt.payload.sha256 === sha256);
  },
  findById(proofId: string): VaultEntry | undefined {
    const id = proofId.trim().toUpperCase();
    return read().find((e) => e.receipt.payload.proofId === id);
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useVault(): VaultEntry[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
