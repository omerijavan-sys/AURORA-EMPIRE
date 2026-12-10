"use client";

import { AlertTriangle, Code2, GitFork, Loader2, QrCode, TerminalSquare, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { snapshotFromHash } from "@/lib/share/hash";
import { fetchPublished, hashUrlFor } from "@/lib/share/client";
import { QR_MAX, qrDataUrl } from "@/lib/share/qr";
import type { Snapshot } from "@/lib/project/snapshot";
import { buildDocument } from "@/lib/runtime/document";
import { SandboxFrame, type FrameMessage } from "../runtime/SandboxFrame";
import { Logo } from "../ui/Logo";
import { CopyButton } from "./CopyButton";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Reads the app ID from /s/<id>/ (Cloudflare rewrites every /s/* to this one static page) or ?id=. */
function idFromLocation(): string | null {
  const m = new RegExp(`^${base}/s/([^/]+)/?$`).exec(location.pathname);
  if (m && m[1] !== "_") return decodeURIComponent(m[1]);
  return new URLSearchParams(location.search).get("id");
}

export function SharedApp() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [views, setViews] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [bar, setBar] = useState(true);
  const [qr, setQr] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [logs, setLogs] = useState<{ level: string; text: string }[]>([]);
  const [showLogs, setShowLogs] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const fromHash = snapshotFromHash(location.hash);
        if (fromHash) return setSnap(fromHash);
        const found = idFromLocation();
        if (!found) throw new Error("This link doesn't point to an app.");
        setId(found);
        const r = await fetchPublished(found);
        setSnap(r.snapshot);
        setViews(r.views);
      } catch (err) {
        setError((err as Error).message);
      }
    })();
  }, []);

  useEffect(() => {
    if (snap) document.title = `${snap.title} · CodeForge Live`;
  }, [snap]);

  const html = useMemo(() => (snap ? buildDocument(snap.runtime, snap.files, { bridge: true, overlay: true, title: snap.title }) : ""), [snap]);
  const url = typeof location !== "undefined" ? location.href : "";
  const remixHref = snap ? (id ? `${base}/?remix=${encodeURIComponent(id)}` : hashUrlFor(snap).replace("/s/#", "/#")) : "#";

  useEffect(() => {
    if (showQr && !qr && url && url.length <= QR_MAX) qrDataUrl(url, 320).then(setQr, () => {});
  }, [showQr, qr, url]);

  const onMessage = (m: FrameMessage) => {
    if (m.type === "console") setLogs((l) => [...l, { level: m.level, text: m.text }].slice(-200));
    else if (m.type === "result") setLogs((l) => [...l, { level: "result", text: m.text }].slice(-200));
  };

  if (error) {
    return (
      <main className="grid min-h-dvh place-items-center bg-obsidian p-6 text-center text-zinc-200">
        <div className="max-w-sm">
          <AlertTriangle className="mx-auto h-8 w-8 text-gold" />
          <h1 className="mt-3 text-lg font-semibold">Can't open this app</h1>
          <p className="mt-1 text-sm text-zinc-400">{error}</p>
          <a href={`${base}/`} className="mt-5 inline-block rounded-xl bg-gradient-to-br from-crimson to-gold px-4 py-2 text-sm font-semibold text-white">
            Open CodeForge Live
          </a>
        </div>
      </main>
    );
  }
  if (!snap) {
    return (
      <main className="grid min-h-dvh place-items-center bg-obsidian">
        <Loader2 className="h-6 w-6 animate-spin text-gold" />
      </main>
    );
  }

  const errors = logs.filter((l) => l.level === "error").length;

  return (
    <main className="fixed inset-0 bg-obsidian">
      <SandboxFrame html={html} title={snap.title} onMessage={onMessage} className={`h-full w-full border-0 ${snap.runtime === "python" ? "bg-obsidian" : "bg-white"}`} />

      {bar ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 z-10 flex justify-center px-3">
          <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-2xl border border-white/10 bg-black/60 p-1.5 text-zinc-100 shadow-2xl backdrop-blur-xl">
            <a href={`${base}/`} className="flex items-center gap-2 rounded-xl px-2 py-1" title="Made with CodeForge Live">
              <Logo className="h-6 w-6" />
              <span className="max-w-40 truncate text-xs font-medium">{snap.title}</span>
            </a>
            {views !== null && <span className="hidden px-1 text-[10px] text-zinc-500 sm:inline">{views} view{views === 1 ? "" : "s"}</span>}
            <button onClick={() => setShowLogs((s) => !s)} className="relative rounded-xl p-2 text-zinc-300 hover:bg-white/10" aria-label="Console">
              <TerminalSquare className="h-4 w-4" />
              {errors > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />}
            </button>
            <button onClick={() => setShowQr(true)} className="rounded-xl p-2 text-zinc-300 hover:bg-white/10" aria-label="QR code">
              <QrCode className="h-4 w-4" />
            </button>
            <a href={remixHref} className="flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-crimson to-gold px-3 py-1.5 text-xs font-semibold text-white">
              <GitFork className="h-3.5 w-3.5" /> Remix
            </a>
            <button onClick={() => setBar(false)} className="rounded-xl p-2 text-zinc-500 hover:bg-white/10" aria-label="Hide bar">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setBar(true)} aria-label="Show CodeForge bar" className="fixed bottom-3 right-3 z-10 rounded-full border border-white/10 bg-black/60 p-2 backdrop-blur-xl">
          <Code2 className="h-4 w-4 text-gold" />
        </button>
      )}

      {showLogs && (
        <div className="fixed inset-x-3 bottom-20 z-10 mx-auto max-h-[40dvh] max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-black/80 p-3 font-mono text-[11px] text-zinc-200 backdrop-blur-xl">
          {logs.length === 0 && <p className="text-zinc-500">No console output yet.</p>}
          {logs.map((l, i) => (
            <p key={i} className={`whitespace-pre-wrap break-words ${l.level === "error" ? "text-red-300" : l.level === "warn" ? "text-amber-300" : ""}`}>
              {l.text}
            </p>
          ))}
        </div>
      )}

      {showQr && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-black/70 p-6 backdrop-blur-sm" onClick={() => setShowQr(false)}>
          <div className="w-full max-w-xs rounded-2xl border border-white/10 bg-[#0D0D10] p-5 text-center" onClick={(e) => e.stopPropagation()}>
            {qr ? <img src={qr} alt="QR code for this app" className="mx-auto rounded-xl bg-white p-1.5" width={240} height={240} /> : <p className="text-sm text-zinc-400">This link is too long for a QR code.</p>}
            <p className="mt-3 text-sm font-medium text-white">Scan to open on your phone</p>
            <div className="mt-3 flex justify-center">
              <CopyButton text={url} label="Copy link" />
            </div>
          </div>
        </div>
      )}

      <p className="sr-only">
        This app was made by a CodeForge Live user and runs in a sandbox that can't see your data on this site. It is not reviewed.
      </p>
    </main>
  );
}
