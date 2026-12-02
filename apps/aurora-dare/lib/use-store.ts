"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { emptyTally, play, type Action } from "./game";
import { record } from "./stats";
import { freshSaved, load, write, type Saved } from "./storage";

export interface Store {
  saved: Saved;
  /** False until what was saved on this phone has been read. */
  ready: boolean;
  /** The newest value, for code that cannot wait for the next draw of the screen. */
  now: () => Saved;
  act: (action: Action) => void;
  update: (change: (saved: Saved) => Partial<Saved>) => void;
}

export function useStore(): Store {
  const current = useRef<Saved>(freshSaved());
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    current.current = load();
    setReady(true);
  }, []);

  const put = useCallback((change: Partial<Saved>) => {
    const next = { ...current.current, ...change };
    for (const key of Object.keys(change) as (keyof Saved)[]) {
      if (next[key] !== current.current[key]) write(key, next[key]);
    }
    current.current = next;
    setVersion((v) => v + 1);
  }, []);

  const act = useCallback(
    (action: Action) => {
      const saved = current.current;
      const game = play(saved.game, action);
      if (game === saved.game) return;
      let alltime = saved.alltime;
      for (const player of game.players) {
        alltime = record(alltime, player, saved.game.tallies[player.id] ?? emptyTally(), game.tallies[player.id] ?? emptyTally());
      }
      put(alltime === saved.alltime ? { game } : { game, alltime });
    },
    [put],
  );

  const update = useCallback((change: (saved: Saved) => Partial<Saved>) => put(change(current.current)), [put]);
  const now = useCallback(() => current.current, []);

  return useMemo(
    () => ({ saved: current.current, ready, now, act, update }),
    // The version counts every change, so a new store object follows each one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, version, now, act, update],
  );
}
