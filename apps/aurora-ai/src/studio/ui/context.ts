import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { Store } from "../store";
import type { Engine } from "../engine";
import type { Clip } from "../types";

export type Tab = "piano" | "drums" | "mixer" | "lyrics" | "ai";
export interface RecState { track: string; start: number }
export interface Ed {
  store: Store; engine: Engine; projectId: string;
  sel: { track: string | null; clip: string | null };
  select: (track: string | null, clip?: string | null) => void;
  tab: Tab; setTab: (t: Tab) => void;
  zoom: number; setZoom: (z: number) => void;
  rec: RecState | null; saving: boolean;
  /** the take's level every 50 ms while recording */
  recPeaks: { current: number[] };
  toggleRecord: () => void;
  clipboard: { current: Clip | null };
  /** signed links for audio added after the project was opened (a generated song) */
  addUrls: (rec: string[], gen: string[]) => Promise<void>;
  flushSave: () => Promise<boolean>;
  /** the plans and top-ups page */
  openPlans: () => void;
}
export const EdContext = createContext<Ed | null>(null);
export function useEd(): Ed {
  const e = useContext(EdContext);
  if (!e) throw new Error("Astria Studio editor context missing");
  return e;
}

/** Re-renders with the playhead about 30 times a second while playing. */
export function usePlayhead(engine: Engine): number {
  const [b, setB] = useState(() => engine.transport.position());
  useEffect(() => {
    let raf = 0, last = -1;
    const tick = () => {
      const p = engine.transport.position();
      if (Math.abs(p - last) > 1e-4) { last = p; setB(p); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine]);
  return b;
}
export function usePlaying(engine: Engine): boolean {
  const [p, setP] = useState(engine.transport.playing);
  useEffect(() => engine.transport.subscribe(() => setP(engine.transport.playing)), [engine]);
  return p;
}

/** Re-renders when an audio clip's file finishes loading (or fails). */
export function useBuffersVersion(engine: Engine): number {
  return useSyncExternalStore((f) => engine.buffers.subscribe(f), () => engine.buffers.version);
}
