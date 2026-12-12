import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { fn, sb, sessionFromKey, siteKey, takeHandedKey } from "./supabase";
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
  signingIn: boolean;
};
const C = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(C);

const BAG_KEY = "hypecraft-bag";
// Only well-formed lines survive, so a damaged saved bag can't stop the app from opening.
const loadBag = (): BagLine[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BAG_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((l): l is BagLine => !!l && typeof l === "object" && typeof l.product_id === "string" && typeof l.title === "string"
      && typeof l.seller_id === "string" && Number.isFinite(l.price) && Number.isInteger(l.qty) && l.qty > 0).slice(0, 50);
  } catch { return []; }
};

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
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const handed = takeHandedKey(); // back from "Sign in with Primegram"
    sb.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      const key = handed ?? (data.session ? null : siteKey()); // already signed in on the home page? sign in here too
      if (!key || (data.session && !handed)) return;
      setSigningIn(true);
      try { await sessionFromKey(key); if (handed) toast("Welcome to HypeCraft ✦"); }
      catch (e) { if (handed) toast((e as Error).message, "err"); }
      setSigningIn(false);
    });
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []); // eslint-disable-line

  // Someone may have paid on Paystack and never come back: ask Paystack about recent unconfirmed checkouts.
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    fn<{ checked: Record<string, string> }>("bz-checkout", { action: "sweep" }).then(({ checked }) => {
      const v = Object.values(checked ?? {});
      if (v.includes("paid")) { setBag([]); toast("Payment confirmed ✦ Your order is in the vault"); }
      if (v.includes("late_refund_due")) toast("A payment arrived after your items were released. We'll refund it — see Vault.", "err");
    }).catch(() => { /* offline: try next time */ });
  }, [uid]); // eslint-disable-line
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
    const cols = "id,user_id,store_name,slug,bio,city,accent_hex,kyc_status,rating_avg,rating_count";
    let { data, error } = await sb.from("bz_sellers").select(cols + ",is_demo").in("id", need);
    if (error) ({ data } = await sb.from("bz_sellers").select(cols).in("id", need) as any); // before the is_demo column exists
    if (data) setSellers((s) => ({ ...s, ...Object.fromEntries((data as any[]).map((x) => [x.id, { ...x, is_demo: x.is_demo ?? x.user_id == null } as Seller])) }));
  }, [sellers]);
  const requireAuth = useCallback(() => { if (session) return true; setAuthOpen(true); return false; }, [session]);

  const value = useMemo<Ctx>(() => ({
    session, tab, setTab, bag, addToBag,
    setQty: (i, q) => setBag((b) => b.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Math.min(10, q)) } : x))),
    removeLine: (i) => setBag((b) => b.filter((_, j) => j !== i)), clearBag: () => setBag([]),
    ambient, setAmbient, toast, toasts, compare, toggleCompare, clearCompare: () => setCompare([]),
    quick, openQuick: setQuick, authOpen, setAuthOpen, requireAuth, sellers, loadSellers, signingIn,
  }), [session, tab, setTab, bag, addToBag, ambient, setAmbient, toast, toasts, compare, toggleCompare, quick, authOpen, requireAuth, sellers, loadSellers, signingIn]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
