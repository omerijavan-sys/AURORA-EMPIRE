"use client";

import { Cloud, ExternalLink, Globe, HardDrive, Loader2, Share2, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { publishNotes, unpublishNotes } from "@/lib/share/client";
import { vault } from "@/lib/vault/db";
import type { Session } from "@/lib/vault/types";

export function ShareDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const [transcript, setTranscript] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const share = session.share;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-3 backdrop-blur-sm sm:place-items-center" onClick={onClose} role="dialog" aria-modal aria-label="Share notes">
      <div className="glass-panel animate-rise w-full max-w-lg rounded-[28px] p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">Shareable study link</p>
            <h2 className="mt-1 text-lg font-semibold">{share ? "Your notes are shared" : "Share these notes"}</h2>
          </div>
          <button type="button" onClick={onClose} className="text-white/50 hover:text-white" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        {!share ? (
          <>
            <p className="mt-3 text-sm leading-relaxed text-white/60">
              Publishes a read-only page with the summary, takeaways, action items, definitions and flashcards. <b className="text-white/80">The recording is never uploaded.</b>
            </p>
            <label className="mt-4 flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm">
              <input type="checkbox" checked={transcript} onChange={(e) => setTranscript(e.target.checked)} className="mt-1 accent-gold" />
              <span>
                Include the transcript text
                <span className="block text-xs text-white/45">Off by default. Anyone with the link could read every word that was said.</span>
              </span>
            </label>
            <Button
              variant="gold"
              className="mt-5 w-full"
              disabled={busy || !session.notes}
              onClick={() =>
                act(async () => {
                  const info = await publishNotes(session, { transcript });
                  await vault.update(session.id, { share: info });
                })
              }
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
              Publish study notes
            </Button>
          </>
        ) : (
          <>
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-gold/30 bg-gold/5 p-3">
              <code className="min-w-0 flex-1 truncate font-mono text-xs text-white/80">{share.url}</code>
              <CopyButton value={share.url} label="Copy" />
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-white/50">
              {share.source === "cloud" ? (
                <>
                  <Cloud className="mt-0.5 size-3.5 shrink-0 text-emerald" /> Stored on Cloudflare D1 as text only. Works on any device, and you can unshare it at any time from here.
                </>
              ) : (
                <>
                  <HardDrive className="mt-0.5 size-3.5 shrink-0 text-gold" /> No cloud API here, so the notes ride inside the link itself (after the #, which browsers never
                  send to a server). The link works anywhere; it&apos;s just long.
                </>
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {typeof navigator !== "undefined" && "share" in navigator && (
                <Button variant="gold" onClick={() => void navigator.share({ title: session.title, text: `Study notes: ${session.title}`, url: share.url }).catch(() => {})}>
                  <Share2 className="size-4" /> Share…
                </Button>
              )}
              <a href={share.url} target="_blank" rel="noreferrer" className="glass inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white/90 hover:bg-white/10">
                <ExternalLink className="size-4" /> Open
              </a>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await unpublishNotes(share);
                    await vault.update(session.id, { share: undefined });
                  })
                }
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Unshare
              </Button>
            </div>
          </>
        )}
        {error && <p className="mt-3 rounded-2xl border border-crimson/40 bg-crimson/10 p-3 text-xs text-crimson">{error}</p>}
      </div>
    </div>
  );
}
