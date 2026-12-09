"use client";

/**
 * The app's data: the catalogue, the signed-in account and My Library.
 * With the backend off (the default until it is live), everything works on the device: the built-in tracks,
 * and a library kept in this browser. With it on, the catalogue comes from the server (the built-in tracks
 * stay as the fallback when it can't be reached), and a signed-in person's library is kept on their account.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BACKEND_ON, BackendError, OFFLINE, loadCatalog, rpc } from "@/lib/backend";
import {
  finishSignIn, loadAccount, loadLocalSaved, startSignIn, storeAccount, storeLocalSaved, takeAddress, type Account,
} from "@/lib/account";
import { TRACKS, type Track } from "@/lib/tracks";

type Status = "idle" | "signing-in";

interface DataCtx {
  backend: boolean;
  tracks: Track[];
  account: Account | null;
  status: Status;
  saved: ReadonlySet<string>;
  notice: string;
  dismissNotice: () => void;
  signIn: () => void;
  signOut: () => void;
  toggleSaved: (id: string) => void;
  /** Counts a play for the signed-in person (the server ignores repeats). */
  countPlay: (id: string) => void;
}

const DataContext = createContext<DataCtx | null>(null);

export function useData() {
  const c = useContext(DataContext);
  if (!c) throw new Error("useData must be used inside <DataProvider>");
  return c;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [tracks, setTracks] = useState<Track[]>(TRACKS);
  const [account, setAccount] = useState<Account | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState("");
  const accountRef = useRef<Account | null>(null);
  accountRef.current = account;

  /** The key stopped working (signed out elsewhere, expired, suspended): back to the device's own library. */
  const dropAccount = useCallback((say: string) => {
    storeAccount(null);
    setAccount(null);
    setSaved(new Set(loadLocalSaved()));
    setNotice(say);
  }, []);

  /** Loads the account's library, and moves anything saved on this device into it. */
  const openAccount = useCallback(
    async (a: Account) => {
      setAccount(a);
      try {
        const local = loadLocalSaved();
        for (const id of local) await rpc("auratunes_save", { p_token: a.token, p_track: id, p_saved: true }).catch(() => null);
        const me = await rpc<{ saved?: unknown } | null>("auratunes_me", { p_token: a.token });
        if (!me) return dropAccount("You were signed out. Sign in again to see your library.");
        storeLocalSaved([]);
        setSaved(new Set(Array.isArray(me.saved) ? me.saved.filter((x): x is string => typeof x === "string") : []));
      } catch {
        // offline: keep the account; the library loads next time
      }
    },
    [dropAccount],
  );

  // On first load: the device's library, the catalogue, and the account (or Primegram's answer to a sign-in).
  useEffect(() => {
    setSaved(new Set(loadLocalSaved()));
    if (!BACKEND_ON) return;
    let live = true;
    void loadCatalog().then((got) => live && got && setTracks(got));

    const address = takeAddress();
    if (address && "answer" in address) {
      setStatus("signing-in");
      finishSignIn(address.answer)
        .then((r) => {
          if (!live) return;
          if ("account" in r) return openAccount(r.account);
          setNotice(r.problem);
        })
        .catch((e) => live && setNotice(e instanceof BackendError && e.say ? e.say : OFFLINE))
        .finally(() => live && setStatus("idle"));
    } else {
      const a = loadAccount();
      if (a) void openAccount(a);
      if (address && "start" in address) void startSignIn().then((p) => p && setNotice(p));
    }
    return () => {
      live = false;
    };
  }, [openAccount]);

  const signIn = useCallback(() => {
    if (!BACKEND_ON) return;
    setNotice("");
    void startSignIn().then((p) => p && setNotice(p));
  }, []);

  const signOut = useCallback(() => {
    const a = accountRef.current;
    if (!a) return;
    void rpc("auratunes_sign_out", { p_token: a.token }).catch(() => null);
    storeAccount(null);
    setAccount(null);
    setSaved(new Set(loadLocalSaved()));
  }, []);

  const savedRef = useRef(saved);
  savedRef.current = saved;

  const toggleSaved = useCallback(
    (id: string) => {
      const a = accountRef.current;
      const nowSaved = !savedRef.current.has(id);
      const flip = (on: boolean) => (s: ReadonlySet<string>) => {
        const n = new Set(s);
        if (on) n.add(id);
        else n.delete(id);
        return n;
      };
      const next = flip(nowSaved)(savedRef.current);
      savedRef.current = next;
      setSaved(next);
      if (!a) return storeLocalSaved([...next]);
      // on the account: show the change at once, put it back if the server says no
      rpc<boolean | null>("auratunes_save", { p_token: a.token, p_track: id, p_saved: nowSaved })
        .then((ok) => {
          if (ok === null) dropAccount("You were signed out. Sign in again to keep your library.");
        })
        .catch((e) => {
          setSaved(flip(!nowSaved));
          setNotice(e instanceof BackendError && e.say ? e.say : OFFLINE);
        });
    },
    [dropAccount],
  );

  const countPlay = useCallback((id: string) => {
    const a = accountRef.current;
    if (!a) return;
    rpc<number | null>("auratunes_play", { p_token: a.token, p_track: id })
      .then((plays) => {
        if (typeof plays === "number" && Number.isSafeInteger(plays) && plays >= 0) {
          setTracks((list) => list.map((t) => (t.id === id ? { ...t, plays } : t)));
        }
      })
      .catch(() => null); // a missed count is not worth bothering anyone about
  }, []);

  const value = useMemo<DataCtx>(
    () => ({
      backend: BACKEND_ON, tracks, account, status, saved, notice,
      dismissNotice: () => setNotice(""), signIn, signOut, toggleSaved, countPlay,
    }),
    [tracks, account, status, saved, notice, signIn, signOut, toggleSaved, countPlay],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
