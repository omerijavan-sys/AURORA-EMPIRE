"use client";

import { useSyncExternalStore } from "react";
import type { TrustVerdict } from "./score.ts";

// Forensic reports saved to My Vault (localStorage), alongside signed receipts.

const KEY = "veripulse.reports.v1";
const MAX = 200;

export interface ForensicReport {
  reportId: string;
  createdAt: number;
  file: { name: string; size: number; type: string; sha256: string };
  score: number;
  verdict: TrustVerdict;
  factors: { layer: string; label: string; points: number }[];
  missing: string[];
  metadata: {
    make?: string;
    model?: string;
    software?: string;
    originalDate?: string;
    modifyDate?: string;
    hasGps: boolean;
    hasC2pa: boolean;
    stripped: boolean;
    markers: { kind: string; label: string }[];
  } | null;
  ela: { quality: number; meanError: number; hotFraction: number; anomaly: number } | null;
  ai: { model: string; probabilityAi: number; device: string } | null;
  receipt: { proofId: string; verdict: string } | null;
  thumbnail?: string;
}

const EMPTY: ForensicReport[] = [];
let cache: ForensicReport[] | null = null;
const listeners = new Set<() => void>();

function read(): ForensicReport[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    cache = Array.isArray(raw) ? (raw.filter((r) => r && typeof r.reportId === "string" && r.file?.sha256) as ForensicReport[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: ForensicReport[]) {
  let next = list.slice(0, MAX);
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      break;
    } catch {
      const i = next.findLastIndex((r) => r.thumbnail);
      if (i >= 0) next = next.map((r, j) => (j === i ? { ...r, thumbnail: undefined } : r));
      else if (next.length > 1) next = next.slice(0, -1);
      else break;
    }
  }
  cache = next;
  listeners.forEach((l) => l());
}

export function newReportId(): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let id = "";
  for (const b of crypto.getRandomValues(new Uint8Array(9))) id += alphabet[b & 31];
  return `FR-${id.slice(0, 4)}-${id.slice(4, 9)}`;
}

export const reports = {
  list: read,
  add(r: ForensicReport) {
    write([r, ...read().filter((x) => x.reportId !== r.reportId)]);
  },
  remove(id: string) {
    write(read().filter((r) => r.reportId !== id));
  },
  clear() {
    write([]);
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useReports(): ForensicReport[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
