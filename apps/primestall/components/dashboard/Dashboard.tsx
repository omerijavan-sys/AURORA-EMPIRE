"use client";
// Creator dashboard: storefront builder with a live phone preview, analytics, orders, promoters and payouts.

import { BarChart3, Check, Copy, ExternalLink, Eye, Loader2, LogOut, Megaphone, Receipt, Store, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getBackend, savedSession, saveSession, type Backend } from "@/lib/client/backend";
import type { CreatorStore, Product } from "@/lib/types";
import { publicProduct } from "@/lib/validate";
import { PhoneFrame, StoreView } from "../StoreView";
import { AffiliatesPanel } from "./AffiliatesPanel";
import { AnalyticsPanel } from "./AnalyticsPanel";
import { Builder } from "./Builder";
import { Onboarding } from "./Onboarding";
import { OrdersPanel } from "./OrdersPanel";
import { PayoutsPanel } from "./PayoutsPanel";
import { copy } from "./ui";

type Tab = "store" | "analytics" | "orders" | "affiliates" | "payouts";
const TABS: { id: Tab; label: string; icon: typeof Store }[] = [
  { id: "store", label: "Storefront", icon: Store },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "orders", label: "Orders", icon: Receipt },
  { id: "affiliates", label: "Affiliates", icon: Megaphone },
  { id: "payouts", label: "Payouts", icon: Wallet },
];

export function Dashboard() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [session, setSession] = useState<{ token: string; username: string; kind: "remote" | "local" } | null>(null);
  const [saved, setSaved] = useState<CreatorStore | null>(null);
  const [draft, setDraft] = useState<CreatorStore | null>(null);
  const [tab, setTab] = useState<Tab>("store");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    getBackend().then(async (b) => {
      setBackend(b);
      const s = savedSession();
      if (s && s.kind === b.kind) {
        try {
          const store = await b.myStore(s.token);
          setSession(s);
          setSaved(store);
          setDraft(store);
        } catch {
          saveSession(null);
        }
      }
      setBooting(false);
    });
  }, []);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);

  const save = useCallback(async () => {
    if (!backend || !session || !draft) return;
    setSaving(true);
    setError(null);
    try {
      const s = await backend.saveStore(session.token, draft);
      setSaved(s);
      setDraft(s);
      setFlash("Saved. Your store is live.");
      setTimeout(() => setFlash(null), 2500);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, [backend, session, draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [save, dirty]);

  if (booting || !backend)
    return (
      <main className="grid min-h-dvh place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-white/40" />
      </main>
    );

  if (!session || !draft)
    return (
      <Onboarding
        backend={backend}
        onReady={async (s) => {
          saveSession(s);
          const store = await backend.myStore(s.token);
          setSession(s);
          setSaved(store);
          setDraft(store);
        }}
      />
    );

  const storeUrl = `${location.origin}/@${draft.username}`;
  const previewStore = { username: draft.username, currency: draft.currency, profile: draft.profile, products: draft.products.filter((p) => p.active).map(publicProduct) };
  const noop = (_p: Product) => {};

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-obsidian/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 lg:px-6">
          <a href="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-amber-300 to-orange-600 text-sm text-black">PS</span>
            <span className="hidden sm:inline">PrimeStall</span>
          </a>
          <button type="button" onClick={async () => setFlash((await copy(storeUrl)) ? "Store link copied" : storeUrl)} className="glass ml-2 hidden min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm text-white/70 hover:text-white md:flex">
            <span className="truncate">{storeUrl.replace(/^https?:\/\//, "")}</span>
            <Copy className="h-3.5 w-3.5 shrink-0" />
          </button>
          <a href={`/@${draft.username}`} target="_blank" rel="noopener" className="hidden text-white/50 hover:text-white md:block" aria-label="Open store">
            <ExternalLink className="h-4 w-4" />
          </a>
          <div className="ml-auto flex items-center gap-2">
            {backend.health.paystack !== "live" && (
              <span className="hidden rounded-full bg-gold/10 px-2.5 py-1 text-xs font-medium text-gold ring-1 ring-gold/25 sm:inline">
                {backend.kind === "local" ? "Local demo" : backend.health.paystack === "test" ? "Paystack test mode" : "Mock payments"}
              </span>
            )}
            <button type="button" onClick={() => setPreview(true)} className="glass rounded-full p-2 lg:hidden" aria-label="Preview">
              <Eye className="h-4 w-4" />
            </button>
            <button type="button" onClick={save} disabled={!dirty || saving} className="btn-gold flex items-center gap-1.5 rounded-full px-4 py-2 text-sm disabled:opacity-40">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {dirty ? "Save changes" : "Saved"}
            </button>
            <button
              type="button"
              aria-label="Sign out"
              className="rounded-full p-2 text-white/40 hover:text-white"
              onClick={() => {
                if (dirty && !confirm("Discard unsaved changes?")) return;
                saveSession(null);
                setSession(null);
                setDraft(null);
              }}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        <nav className="no-scrollbar mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-3 pb-2 lg:px-5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition ${tab === id ? "bg-white/10 font-semibold text-white" : "text-white/50 hover:text-white"}`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>
      </header>

      {(error || flash) && (
        <div className="fixed inset-x-0 top-28 z-40 flex justify-center px-4">
          <p role="status" className={`glass-strong rounded-full px-4 py-2 text-sm ${error ? "text-red-300" : "text-emerald"}`} onClick={() => setError(null)}>
            {error ?? flash}
          </p>
        </div>
      )}

      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:px-6">
        <main className="min-w-0 space-y-5">
          {tab === "store" && <Builder backend={backend} token={session.token} draft={draft} setDraft={setDraft} />}
          {tab === "analytics" && <AnalyticsPanel backend={backend} token={session.token} currency={draft.currency} />}
          {tab === "orders" && <OrdersPanel backend={backend} token={session.token} />}
          {tab === "affiliates" && <AffiliatesPanel backend={backend} token={session.token} store={draft} />}
          {tab === "payouts" && (
            <PayoutsPanel
              backend={backend}
              token={session.token}
              store={draft}
              onPayout={(payout) => {
                setSaved((s) => (s ? { ...s, payout } : s));
                setDraft((s) => (s ? { ...s, payout } : s));
              }}
            />
          )}
        </main>
        <aside className="hidden lg:block">
          <div className="sticky top-32">
            <p className="mb-3 text-center text-xs font-medium uppercase tracking-wider text-white/35">Live preview{dirty ? " · unsaved" : ""}</p>
            <PhoneFrame>
              <StoreView store={previewStore} onSelect={noop} compact />
            </PhoneFrame>
          </div>
        </aside>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-4 backdrop-blur lg:hidden" onClick={() => setPreview(false)}>
          <p className="mb-3 text-center text-sm text-white/60">Tap outside to close</p>
          <div onClick={(e) => e.stopPropagation()} className="origin-top scale-[0.9]">
            <PhoneFrame>
              <StoreView store={previewStore} onSelect={noop} compact />
            </PhoneFrame>
          </div>
        </div>
      )}
    </div>
  );
}
