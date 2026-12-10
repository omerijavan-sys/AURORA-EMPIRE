"use client";

import { CloudUpload, ExternalLink, Link2, Loader2, Rocket, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MAX_SNAPSHOT_BYTES, snapshotBytes, snapshotOf } from "@/lib/project/snapshot";
import type { Project } from "@/lib/project/types";
import { QR_MAX, qrDataUrl } from "@/lib/share/qr";
import { listPublished, publish, unpublish, type Published } from "@/lib/share/client";
import { HotButton, IconButton } from "../ui/buttons";
import { Modal } from "../ui/Modal";
import { CopyButton } from "./CopyButton";

export function PublishDialog({ open, onClose, project }: { open: boolean; onClose: () => void; project: Project }) {
  const snapshot = useMemo(() => snapshotOf(project), [project]);
  const bytes = useMemo(() => snapshotBytes(snapshot), [snapshot]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Published | null>(null);
  const [qr, setQr] = useState("");
  const [mine, setMine] = useState<Published[]>([]);

  useEffect(() => {
    if (open) {
      setResult(null);
      setError("");
      setQr("");
      setMine(listPublished());
    }
  }, [open]);

  useEffect(() => {
    if (!result) return;
    if (result.url.length > QR_MAX) return setQr("");
    qrDataUrl(result.url, 360).then(setQr, () => setQr(""));
  }, [result]);

  const pct = Math.min(100, (bytes / MAX_SNAPSHOT_BYTES) * 100);
  const fits = bytes <= MAX_SNAPSHOT_BYTES;

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await publish(snapshot);
      setResult(r);
      setMine(listPublished());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Publish live app">
      {!result ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-white">{snapshot.title}</p>
            <p className="text-xs text-zinc-500">
              {snapshot.files.length} files · {project.runtime === "python" ? "Python" : "Web"}
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full ${fits ? "bg-gradient-to-r from-crimson to-gold" : "bg-red-500"}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-zinc-400">
              {(bytes / 1024).toFixed(1)} KB of {MAX_SNAPSHOT_BYTES / 1024} KB for a short link
              {!fits && " · too big for a short link, so the code will travel inside the link instead"}
            </p>
          </div>
          <ul className="space-y-1.5 text-xs text-zinc-400">
            <li className="flex gap-2"><CloudUpload className="h-4 w-4 shrink-0 text-gold" /> Saves a snapshot of the code and gives you a short /s/ link and a QR code.</li>
            <li className="flex gap-2"><Link2 className="h-4 w-4 shrink-0 text-gold" /> Offline or too big? You get a link that carries the code itself; nothing is uploaded.</li>
            <li className="flex gap-2"><Rocket className="h-4 w-4 shrink-0 text-gold" /> Anyone with the link can run it full screen and remix it. Don't put passwords or keys in your code.</li>
          </ul>
          {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>}
          <HotButton onClick={go} disabled={busy} className="w-full py-2.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
            {busy ? "Publishing…" : "Publish live app"}
          </HotButton>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            {qr ? (
              <img src={qr} alt="QR code for the app link" width={168} height={168} className="rounded-xl bg-white p-1.5 shadow-[0_0_40px_-10px_#F59E0B]" />
            ) : (
              <div className="grid h-[168px] w-[168px] place-items-center rounded-xl border border-white/10 text-center text-xs text-zinc-500">Link too long for a QR code</div>
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm font-semibold text-white">{result.mode === "cloud" ? "Your app is live" : "Share link ready"}</p>
              <p className="break-all rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-amber-200">
                {result.url.length > 240 ? `${result.url.slice(0, 240)}…` : result.url}
              </p>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={result.url} label="Copy link" />
                <a href={result.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10">
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button
                    onClick={() => navigator.share({ title: result.title, url: result.url }).catch(() => {})}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    Share…
                  </button>
                )}
              </div>
              {result.note && <p className="text-xs text-zinc-500">{result.note}</p>}
            </div>
          </div>
        </div>
      )}

      {mine.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Published from this browser</p>
          <ul className="divide-y divide-white/5 rounded-xl border border-white/10">
            {mine.slice(0, 8).map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                <a href={p.url} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-zinc-200 hover:text-white">
                  {p.title} <span className="font-mono text-zinc-500">/s/{p.id}</span>
                </a>
                <IconButton
                  label="Unpublish"
                  className="h-7 w-7 hover:text-red-400"
                  onClick={async () => {
                    if (!confirm(`Unpublish "${p.title}"? The link will stop working.`)) return;
                    try {
                      await unpublish(p);
                      setMine(listPublished());
                    } catch (err) {
                      setError((err as Error).message);
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
