"use client";

import { Cpu, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { DocView } from "@/components/doc/DocView";
import { ScanStudio } from "@/components/scan/ScanStudio";
import { LockScreen } from "@/components/vault/LockScreen";
import { VaultPanel } from "@/components/vault/VaultPanel";
import { sync, useSync } from "@/lib/sync/client";
import { useVault } from "@/lib/vault/db";
import { InstallBanner } from "./InstallBanner";
import { Logo } from "./Logo";
import { TABS, hashFor, routeFromHash, type Route, type TabId } from "./routes";

export function AppShell() {
  const [route, setRoute] = useState<Route>({ view: "scan" });
  const [secure, setSecure] = useState(true);
  const v = useVault();
  const syncState = useSync();

  useEffect(() => {
    const read = () => setRoute(routeFromHash(window.location.hash));
    read();
    setSecure(window.isSecureContext);
    window.addEventListener("hashchange", read);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
    }
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // Background sync on open and when coming back online, only if the user turned sync on.
  const syncOn = syncState.state !== "off";
  const ready = v.status === "ready";
  useEffect(() => {
    if (!syncOn || !ready) return;
    const t = window.setTimeout(() => void sync.now(), 1500);
    const online = () => void sync.now();
    window.addEventListener("online", online);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", online);
    };
  }, [syncOn, ready]);

  const go = (r: Route, push = true) => {
    setRoute(r);
    if (push) history.pushState(null, "", hashFor(r));
    else history.replaceState(null, "", hashFor(r));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const open = (id: string) => go({ view: "doc", id });
  const tab: TabId = route.view === "vault" || route.view === "doc" ? "vault" : "scan";

  return (
    <div className="relative min-h-dvh">
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-drift absolute -left-40 -top-40 size-[34rem] rounded-full bg-gold/10 blur-[120px]" />
        <div className="animate-drift absolute -right-40 top-1/3 size-[30rem] rounded-full bg-cyan/10 blur-[120px] [animation-delay:-8s]" />
        <div className="absolute bottom-0 left-1/3 size-[22rem] rounded-full bg-crimson/5 blur-[120px]" />
      </div>

      <header className="glass sticky top-0 z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button type="button" onClick={() => go({ view: "scan" })} aria-label="SnapDoc Studio home" className="text-left">
            <Logo />
          </button>
          <nav className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/5 p-1 md:flex" aria-label="Sections">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => go({ view: t.id })}
                aria-current={tab === t.id ? "page" : undefined}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                  tab === t.id ? "bg-white/12 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.15)]" : "text-white/55 hover:text-white"
                }`}
              >
                <t.icon className="size-4" />
                {t.label}
                {t.id === "vault" && v.docs.length > 0 && <span className="rounded-full bg-white/10 px-1.5 text-[10px] tabular-nums text-white/70">{v.docs.length}</span>}
              </button>
            ))}
          </nav>
          <span className="flex items-center gap-1.5 rounded-full border border-cyan/30 bg-cyan/10 px-3 py-1.5 text-[11px] font-semibold text-cyan">
            <Cpu className="size-3.5" />
            <span className="hidden sm:inline">100% on-device</span>
            <span className="sm:hidden">Local</span>
          </span>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 md:pb-16">
        {!secure && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-crimson/40 bg-crimson/10 p-4 text-sm text-crimson">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <p>
              The camera and the encrypted vault need a secure connection. Open SnapDoc over <b>https://</b> or on <b>localhost</b>. You can still upload images.
            </p>
          </div>
        )}
        {v.backend === "localstorage" && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-sm text-gold">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <p>This browser blocks the encrypted vault (private browsing?). Text is kept in local storage and page images only until you close this tab.</p>
          </div>
        )}
        <InstallBanner />
        {v.status === "locked" ? (
          <LockScreen />
        ) : (
          <div key={route.view === "doc" ? `d-${route.id}` : route.view} className="animate-rise">
            {route.view === "scan" && <ScanStudio onOpen={open} />}
            {route.view === "vault" && <VaultPanel onOpen={open} onScan={() => go({ view: "scan" })} />}
            {route.view === "doc" && <DocView id={route.id} onBack={() => (history.length > 1 ? history.back() : go({ view: "vault" }, false))} />}
          </div>
        )}
      </main>

      <nav className="glass-panel pb-safe fixed inset-x-3 bottom-3 z-30 rounded-[28px] px-2 pt-2 md:hidden" aria-label="Sections">
        <div className="grid grid-cols-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => go({ view: t.id })}
              aria-current={tab === t.id ? "page" : undefined}
              className={`relative flex flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-medium transition ${tab === t.id ? "text-white" : "text-white/45"}`}
            >
              <span className={`grid size-9 place-items-center rounded-2xl transition ${tab === t.id ? (t.id === "scan" ? "bg-gold/20 text-gold" : "bg-white/12") : ""}`}>
                <t.icon className="size-5" />
              </span>
              {t.short}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
