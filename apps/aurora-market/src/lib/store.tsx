import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb } from "./supabase";
import type { BagLine, Product, Seller } from "./types";

export type Tab = "explore" | "lens" | "drops" | "bag" | "vault";
type Toast = { id: number; text: string; tone?: "ok" | "err" };

type Ctx = {
  session: Session | null; tab: Tab; setTab: (t: Tab) => void;
  bag: BagLine[]; addToBag: (l: BagLine) => void; setQty: (i: number, q: number) => void; removeLine: (i: number) => void; clearBag: () => void;
  ambient: string; setAmbient: (hex?: string | null) => void;
  toast: (text: string, tone?: "ok" | "err") => void; toasts: Toast[];
  compare: Product[]; toggleCompare: (p: Product) => void; clearCompare: () => void;
  quick: Product | null; openQuick: (p: Product | null) => void;
  authOpen: boolean; setAuthOpen: (b: boolean) => void; requireAuth: () => boolean;
  sellers: Record<string, Seller>; loadSellers: (ids: string[]) => Promise<void>;
};
const C = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(C);

const BAG_KEY = "aurora-market-bag";
const loadBag = (): BagLine[] => { try { return JSON.parse(localStorage.getItem(BAG_KEY) || "[]"); } catch { return []; } };

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTabRaw] = useState<Tab>("explore");
  const [bag, setBag] = useState<BagLine[]>(loadBag);
  const [ambient, setAmbientRaw] = useState("#e11d48");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [compare, setCompare] = useState<Product[]>([]);
  const [quick, setQuick] = useState<Product | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [sellers, setSellers] = useState<Record<string, Seller>>({});

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { try { localStorage.setItem(BAG_KEY, JSON.stringify(bag)); } catch { /* private mode */ } }, [bag]);

  const toast = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random(); setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  const setTab = useCallback((t: Tab) => { setTabRaw(t); window.scrollTo({ top: 0, behavior: "smooth" }); }, []);
  const setAmbient = useCallback((hex?: string | null) => { if (hex && /^#[0-9a-f]{6}$/i.test(hex)) setAmbientRaw(hex); }, []);
  const addToBag = useCallback((l: BagLine) => {
    setBag((b) => {
      const i = b.findIndex((x) => x.product_id === l.product_id && x.size === l.size && (x.drop_id ?? null) === (l.drop_id ?? null));
      if (i >= 0) { const n = [...b]; n[i] = { ...n[i], qty: Math.min(10, n[i].qty + l.qty) }; return n; }
      return [...b, l].slice(0, 20);
    });
  }, []);
  const toggleCompare = useCallback((p: Product) => setCompare((c) => c.some((x) => x.id === p.id) ? c.filter((x) => x.id !== p.id) : c.length >= 3 ? [...c.slice(1), p] : [...c, p]), []);
  const loadSellers = useCallback(async (ids: string[]) => {
    const need = [...new Set(ids)].filter((id) => id && !sellers[id]); if (!need.length) return;
    const { data } = await sb.from("bz_sellers").select("id,user_id,store_name,slug,bio,city,accent_hex,kyc_status,rating_avg,rating_count").in("id", need);
    if (data) setSellers((s) => ({ ...s, ...Object.fromEntries(data.map((x) => [x.id, x as Seller])) }));
  }, [sellers]);
  const requireAuth = useCallback(() => { if (session) return true; setAuthOpen(true); return false; }, [session]);

  const value = useMemo<Ctx>(() => ({
    session, tab, setTab, bag, addToBag,
    setQty: (i, q) => setBag((b) => b.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.min(10, q)) } : x))),
    removeLine: (i) => setBag((b) => b.filter((_, j) => j !== i)), clearBag: () => setBag([]),
    ambient, setAmbient, toast, toasts, compare, toggleCompare, clearCompare: () => setCompare([]),
    quick, openQuick: setQuick, authOpen, setAuthOpen, requireAuth, sellers, loadSellers,
  }), [session, tab, setTab, bag, addToBag, ambient, setAmbient, toast, toasts, compare, toggleCompare, quick, authOpen, requireAuth, sellers, loadSellers]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
