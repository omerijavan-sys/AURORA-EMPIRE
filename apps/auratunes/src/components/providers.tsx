"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AuraEngine } from "@/lib/audio-engine";
import type { Genre, Track } from "@/lib/tracks";
import { DataProvider, useData } from "./data";

/* ------------------------------------------------------------------ */
/* Player                                                              */
/* ------------------------------------------------------------------ */
interface PlayerCtx {
  current: Track | null;
  playing: boolean;
  volume: number;
  unlocked: ReadonlySet<string>;
  playTrack: (t: Track, startAt?: number) => void;
  toggle: (t?: Track) => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  setVolume: (v: number) => void;
  /** Mock unlock — real checkout arrives with the payments step. */
  unlock: (id: string) => void;
  engine: AuraEngine;
}

const PlayerContext = createContext<PlayerCtx | null>(null);

export function usePlayer() {
  const c = useContext(PlayerContext);
  if (!c) throw new Error("usePlayer must be used inside <Providers>");
  return c;
}

/** Live playback position in seconds (re-renders ~30fps while playing). */
export function usePosition() {
  const { engine } = usePlayer();
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot, () => 0);
}

/* ------------------------------------------------------------------ */
/* Browse (search / genre filter)                                      */
/* ------------------------------------------------------------------ */
interface BrowseCtx {
  query: string;
  genre: Genre | null;
  setQuery: (q: string) => void;
  setGenre: (g: Genre | null) => void;
  filter: (tracks: Track[]) => Track[];
}

const BrowseContext = createContext<BrowseCtx | null>(null);

export function useBrowse() {
  const c = useContext(BrowseContext);
  if (!c) throw new Error("useBrowse must be used inside <Providers>");
  return c;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <DataProvider>
      <PlayerAndBrowse>{children}</PlayerAndBrowse>
    </DataProvider>
  );
}

function PlayerAndBrowse({ children }: { children: ReactNode }) {
  const { tracks, countPlay } = useData();
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  /* --- player --- */
  const engineRef = useRef<AuraEngine | null>(null);
  if (!engineRef.current) engineRef.current = new AuraEngine();
  const engine = engineRef.current;

  const [current, setCurrent] = useState<Track | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVol] = useState(0.8);
  const [unlocked, setUnlocked] = useState<ReadonlySet<string>>(new Set());
  const currentRef = useRef<Track | null>(null);
  currentRef.current = current;
  const playingRef = useRef(false);
  playingRef.current = playing;

  const playTrack = useCallback(
    (t: Track, startAt = 0) => {
      if (t.id !== currentRef.current?.id) countPlay(t.id);
      currentRef.current = t;
      setCurrent(t);
      setPlaying(true);
      engine.load(t, startAt);
    },
    [engine, countPlay],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      const cur = currentRef.current;
      if (!cur) return;
      const list = tracksRef.current;
      const i = list.findIndex((t) => t.id === cur.id);
      playTrack(list[(i + dir + list.length) % list.length]);
    },
    [playTrack],
  );

  const toggle = useCallback(
    (t?: Track) => {
      const cur = currentRef.current;
      if (t && t.id !== cur?.id) return playTrack(t);
      if (!cur) return;
      if (engine.getPosition() >= cur.duration - 0.05) return playTrack(cur);
      if (playingRef.current) engine.pause();
      else engine.play();
      setPlaying(!playingRef.current);
    },
    [engine, playTrack],
  );

  const prev = useCallback(() => {
    // classic behaviour: restart if >3s in, otherwise previous track
    if (engine.getPosition() > 3) engine.seek(0);
    else step(-1);
  }, [engine, step]);

  const setVolume = useCallback(
    (v: number) => {
      setVol(v);
      engine.setVolume(v);
    },
    [engine],
  );

  const unlock = useCallback((id: string) => setUnlocked((s) => new Set(s).add(id)), []);

  useEffect(() => {
    engine.onEnded = () => step(1);
  }, [engine, step]);
  useEffect(() => () => engine.destroy(), [engine]);

  // Space = play / pause (unless typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !currentRef.current) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, button, [role=slider]")) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const player = useMemo<PlayerCtx>(
    () => ({
      current,
      playing,
      volume,
      unlocked,
      playTrack,
      toggle,
      next: () => step(1),
      prev,
      seek: (s) => engine.seek(s),
      setVolume,
      unlock,
      engine,
    }),
    [current, playing, volume, unlocked, playTrack, toggle, step, prev, setVolume, unlock, engine],
  );

  /* --- browse --- */
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState<Genre | null>(null);

  const browse = useMemo<BrowseCtx>(
    () => ({
      query,
      genre,
      setQuery,
      setGenre,
      filter: (tracks) => {
        const q = query.trim().toLowerCase();
        return tracks.filter(
          (t) =>
            (!genre || t.genre === genre) &&
            (!q || `${t.title} ${t.artist} ${t.genre} ${t.key} ${t.bpm}`.toLowerCase().includes(q)),
        );
      },
    }),
    [query, genre],
  );

  return (
    <PlayerContext.Provider value={player}>
      <BrowseContext.Provider value={browse}>{children}</BrowseContext.Provider>
    </PlayerContext.Provider>
  );
}
