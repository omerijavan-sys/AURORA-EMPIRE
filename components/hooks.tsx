"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSession, type Session } from "@/lib/client/storage";

/** undefined while still unknown (server render), null when this phone has no link. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const read = () =>
      setSession((previous) => {
        const next = getSession();
        return previous && next && previous.handle === next.handle && previous.key === next.key ? previous : next;
      });
    read();
    window.addEventListener("ac:storage", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("ac:storage", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return session;
}

/** The current time, ticking. Null until mounted so server and phone never disagree. */
export function useNow(every = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/** Runs now, then again on an interval, but only while the page is being looked at. */
export function usePoll(work: () => void, every: number, active = true) {
  const latest = useRef(work);
  latest.current = work;
  useEffect(() => {
    if (!active) return;
    const run = () => {
      if (document.visibilityState === "visible") latest.current();
    };
    run();
    const timer = setInterval(run, every);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [every, active]);
}

export function useToast() {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    if (text) timer.current = setTimeout(() => setMessage(""), 5000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const toast = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
      {message && <p className="max-w-sm rounded-2xl bg-paper px-4 py-3 text-center text-sm font-bold text-ink shadow-xl">{message}</p>}
    </div>
  );
  return { show, toast };
}
