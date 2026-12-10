"use client";

import { CloudOff, KeyRound, Link2, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { relativeDate } from "@/lib/download";
import { sync, useSync } from "@/lib/sync/client";

/** Optional cross-device sync of text summaries, end-to-end encrypted with a sync code. */
export function SyncCard() {
  const s = useSync();
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="glass-panel rounded-3xl p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-cyan/30 bg-cyan/10 text-cyan">
          <ShieldCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Encrypted sync (optional)</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/50">
            Syncs titles, extracted text, receipt totals and contract notes across your devices. Never images. Encrypted on this device with your sync code, so the
            server only stores ciphertext.
          </p>
        </div>
      </div>

      {s.state === "off" ? (
        joining ? (
          <form
            className="mt-4 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => sync.enable(code));
            }}
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/40 px-4 py-2.5 font-mono text-sm uppercase tracking-wider outline-none placeholder:text-white/25 focus:border-cyan/50"
              aria-label="Sync code from your other device"
            />
            <div className="flex gap-2">
              <Button variant="primary" type="submit" disabled={!code.trim()}>
                <Link2 className="size-4" /> Link
              </Button>
              <Button onClick={() => setJoining(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void run(() => sync.enable())}>
              <KeyRound className="size-4" /> Turn on sync
            </Button>
            <Button onClick={() => setJoining(true)}>
              <Link2 className="size-4" /> I have a sync code
            </Button>
          </div>
        )
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/30 p-3">
            <code className="min-w-0 flex-1 truncate font-mono text-xs tracking-wider text-white/80">{showCode ? s.code : s.code.replace(/[0-9A-Z]/g, "•")}</code>
            <button type="button" className="text-xs text-white/55 hover:text-white" onClick={() => setShowCode((v) => !v)}>
              {showCode ? "Hide" : "Show"}
            </button>
            <CopyButton value={s.code} label="Copy code" />
          </div>
          <p className="text-[11px] leading-relaxed text-white/40">Enter this code on your other device. Anyone with it can read your synced documents, so keep it private.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void sync.now()} disabled={s.state === "syncing"}>
              {s.state === "syncing" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              {s.state === "syncing" ? "Syncing…" : "Sync now"}
            </Button>
            <Button variant="danger" onClick={() => sync.disable()}>
              <CloudOff className="size-4" /> Turn off
            </Button>
            <span className="text-xs text-white/45">
              {s.state === "offline" ? <span className="text-gold">{s.message}{s.pending ? ` ${s.pending} change${s.pending === 1 ? "" : "s"} waiting.` : ""}</span> : s.state === "idle" && s.lastSyncAt ? `${s.message ?? "Synced"} · ${relativeDate(s.lastSyncAt)}` : null}
            </span>
          </div>
        </div>
      )}
      {error && <p className="mt-3 text-xs text-crimson">{error}</p>}
    </div>
  );
}
