/**
 * The open project in memory, with undo and redo (up to 200 steps). Changes are made by passing a function that returns
 * the new state; a burst of changes with the same `merge` key (dragging a fader, typing lyrics) is one undo step.
 */
import { useSyncExternalStore } from "react";
import type { Doc, Meta } from "./types";

export interface State extends Meta { doc: Doc; lyrics: string }
const LIMIT = 200;
const MERGE_MS = 800;

export class Store {
  private past: State[] = [];
  private future: State[] = [];
  private lastMerge: { key: string; at: number } | null = null;
  private subs = new Set<() => void>();
  /** bumps on every change (the autosave watches it) */
  revision = 0;
  constructor(public state: State) {}
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.state;
  private emit() { this.revision++; this.subs.forEach((f) => f()); }

  update(fn: (s: State) => State, merge?: string) {
    const next = fn(this.state);
    if (next === this.state) return;
    const now = Date.now();
    const merging = merge && this.lastMerge?.key === merge && now - this.lastMerge.at < MERGE_MS;
    if (!merging) { this.past.push(this.state); if (this.past.length > LIMIT) this.past.shift(); }
    this.lastMerge = merge ? { key: merge, at: now } : null;
    this.future = [];
    this.state = next;
    this.emit();
  }
  /** Changes the document (most edits). */
  doc(fn: (d: Doc) => Doc, merge?: string) { this.update((s) => { const d = fn(s.doc); return d === s.doc ? s : { ...s, doc: d }; }, merge); }
  /** Replaces everything without an undo step (loading a newer version). */
  reset(s: State) { this.state = s; this.past = []; this.future = []; this.lastMerge = null; this.emit(); }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  undo() { const p = this.past.pop(); if (!p) return; this.future.push(this.state); this.state = p; this.lastMerge = null; this.emit(); }
  redo() { const f = this.future.pop(); if (!f) return; this.past.push(this.state); this.state = f; this.lastMerge = null; this.emit(); }
}

export function useStore<T>(store: Store, pick: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(store.state));
}

/** Small helpers for immutable edits. */
export const mapTrack = (d: Doc, id: string, fn: (t: Doc["tracks"][number]) => Doc["tracks"][number]): Doc => ({ ...d, tracks: d.tracks.map((t) => t.id === id ? fn(t) : t) });
export const mapClip = (d: Doc, id: string, fn: (c: Doc["clips"][number]) => Doc["clips"][number]): Doc => ({ ...d, clips: d.clips.map((c) => c.id === id ? fn(c) : c) });
