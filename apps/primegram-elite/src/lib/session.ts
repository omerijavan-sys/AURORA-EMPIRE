import { useEffect, useState } from "preact/hooks";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

// One app-wide copy of the sign-in state, read from the phone (no network call) and kept fresh by Supabase.
let current: Session | null | undefined;
const subs = new Set<(s: Session | null) => void>();
supabase.auth.getSession().then(({ data }) => { current = data.session; subs.forEach(f => f(current!)); });
supabase.auth.onAuthStateChange((_e, s) => { current = s; subs.forEach(f => f(s)); });

/** undefined while loading, null when signed out. */
export function useSession() {
  const [s, setS] = useState<Session | null | undefined>(current);
  useEffect(() => { subs.add(setS); if (current !== undefined) setS(current); return () => { subs.delete(setS); }; }, []);
  return s;
}
export const myId = () => current?.user.id ?? null;

const GUEST = "elite_guest";
export const isGuest = () => { try { return localStorage.getItem(GUEST) === "1"; } catch { return false; } };
export const setGuest = (on: boolean) => { try { on ? localStorage.setItem(GUEST, "1") : localStorage.removeItem(GUEST); } catch { /* storage blocked */ } };
