"use client";

import { Cpu, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { CaptureStudio } from "@/components/capture/CaptureStudio";
import { VaultPanel } from "@/components/vault/VaultPanel";
import { VerifyPanel } from "@/components/verify/VerifyPanel";
import { cryptoAvailable } from "@/lib/device";
import { useVault } from "@/lib/vault";
import { InstallBanner } from "./InstallBanner";
import { Logo } from "./Logo";
import { TABS, tabFromHash, type TabId } from "./tabs";

export function AppShell() {
  const [tab, setTab] = useState<TabId>("capture");
  const [secure, setSecure] = useState(true);
  const proofs = useVault();

  useEffect(() => {
    const sync = () => setTab(tabFromHash(window.location.hash));
    sync();
    setSecure(cryptoAvailable());
    window.addEventListener("hashchange", sync);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
    }
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const go = (id: TabId) => {
    setTab(id);
    history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="relative min-h-dvh">
      {/* ambient light */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-drift absolute -left-40 -top-40 size-[34rem] rounded-full bg-emerald/10 blur-[120px]" />
        <div className="animate-drift absolute -right-40 top-1/3 size-[30rem] rounded-full bg-cyan/10 blur-[120px] [animation-delay:-8s]" />
        <div className="absolute bottom-0 left-1/3 size-[22rem] rounded-full bg-gold/5 blur-[120px]" />
      </div>

      <header className="glass sticky top-0 z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/5 p-1 md:flex" aria-label="Sections">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => go(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                  tab === t.id ? "bg-white/12 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.15)]" : "text-white/55 hover:text-white"
                }`}
              >
                <t.icon className="size-4" />
                {t.label}
                {t.id === "vault" && proofs.length > 0 && (
                  <span className="rounded-full bg-white/10 px-1.5 text-[10px] tabular-nums text-white/70">{proofs.length}</span>
                )}
              </button>
            ))}
          </nav>
          <span className="flex items-center gap-1.5 rounded-full border border-emerald/30 bg-emerald/10 px-3 py-1.5 text-[11px] font-semibold text-emerald">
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
              Web Crypto and the camera need a secure connection. Open VeriPulse over <b>https://</b> or on <b>localhost</b> to sign and
              verify media.
            </p>
          </div>
        )}
        <InstallBanner />
        <div key={tab} className="animate-rise">
          {tab === "capture" && <CaptureStudio onOpenVault={() => go("vault")} />}
          {tab === "verify" && <VerifyPanel />}
          {tab === "vault" && <VaultPanel onCapture={() => go("capture")} />}
        </div>
      </main>

      {/* mobile dock */}
      <nav className="glass-panel pb-safe fixed inset-x-3 bottom-3 z-30 rounded-[28px] px-2 pt-2 md:hidden" aria-label="Sections">
        <div className="grid grid-cols-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => go(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={`relative flex flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-medium transition ${
                tab === t.id ? "text-white" : "text-white/45"
              }`}
            >
              <span className={`grid size-9 place-items-center rounded-2xl transition ${tab === t.id ? "bg-white/12" : ""}`}>
                <t.icon className="size-5" />
              </span>
              {t.short}
              {t.id === "vault" && proofs.length > 0 && (
                <span className="absolute right-[26%] top-0.5 min-w-4 rounded-full bg-emerald px-1 text-[9px] font-bold leading-4 text-black">
                  {proofs.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
