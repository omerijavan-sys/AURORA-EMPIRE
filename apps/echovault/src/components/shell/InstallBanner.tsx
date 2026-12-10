"use client";

import { Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const KEY = "echovault.install.dismissed";

/** "Add to Home Screen" banner: the native prompt on Chrome/Edge/Android, instructions on iOS Safari. */
export function InstallBanner() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    let dismissed = false;
    try {
      dismissed = Number(localStorage.getItem(KEY) ?? 0) > Date.now() - 14 * 86_400_000;
    } catch {}
    if (standalone || dismissed) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
      setHidden(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent);
    if (isIos) {
      setIos(true);
      setHidden(false);
    }
    const onInstalled = () => setHidden(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  };

  if (hidden) return null;

  return (
    <div className="glass-panel animate-rise mb-5 flex items-center gap-3 rounded-3xl p-3 pl-4" role="region" aria-label="Install EchoVault">
      <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-emerald/30 bg-emerald/10">
        <Download className="size-5 text-emerald" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Install EchoVault</p>
        <p className="text-xs text-white/50">
          {ios ? (
            <>
              Tap <Share className="inline size-3.5 -translate-y-px" /> Share, then &quot;Add to Home Screen&quot;. Works offline like a native app.
            </>
          ) : (
            "Add it to your home screen. Opens full-screen and works offline."
          )}
        </p>
      </div>
      {prompt && (
        <Button
          variant="primary"
          className="!py-2 text-xs"
          onClick={async () => {
            await prompt.prompt();
            const { outcome } = await prompt.userChoice;
            if (outcome === "accepted") setHidden(true);
            setPrompt(null);
          }}
        >
          Install
        </Button>
      )}
      <button onClick={dismiss} className="rounded-full p-2 text-white/45 hover:bg-white/10 hover:text-white" aria-label="Dismiss">
        <X className="size-4" />
      </button>
    </div>
  );
}
