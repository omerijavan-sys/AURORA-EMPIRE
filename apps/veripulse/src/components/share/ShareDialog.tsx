"use client";

import { Cloud, Download, ExternalLink, HardDrive, Loader2, Share2, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import type { ProofReceipt } from "@/lib/crypto";
import { downloadBlob } from "@/lib/download";
import { publishProof, type PublishResult } from "@/lib/ledger";
import { qrDataUrl } from "@/lib/share/qr";
import { renderSealCard } from "@/lib/share/sealCard";
import { vault } from "@/lib/vault";

type Phase = { step: "confirm" } | { step: "working" } | { step: "done"; result: PublishResult; card: Blob; cardUrl: string; qr: string } | { step: "error"; message: string };

export function ShareDialog({
  receipt,
  image,
  trustScore = null,
  onClose,
}: {
  receipt: ProofReceipt;
  image?: Blob | string;
  trustScore?: number | null;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ step: "confirm" });
  const p = receipt.payload;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => () => {
    if (phase.step === "done") URL.revokeObjectURL(phase.cardUrl);
  }, [phase]);

  const publish = async () => {
    setPhase({ step: "working" });
    try {
      const result = await publishProof(receipt, trustScore);
      vault.setPublished(p.proofId, { url: result.url, source: result.source, at: Date.now() });
      const [card, qr] = await Promise.all([renderSealCard({ proof: result.proof, url: result.url, image }), qrDataUrl(result.url)]);
      setPhase({ step: "done", result, card, cardUrl: URL.createObjectURL(card), qr });
    } catch (err) {
      setPhase({ step: "error", message: (err as Error).message });
    }
  };

  const nativeShare = async (result: PublishResult, card: Blob) => {
    const file = new File([card], `${result.proof.id}-veripulse-seal.png`, { type: "image/png" });
    const data: ShareData = { title: "Verified by VeriPulse", text: `Check this is the untouched original: ${result.url}`, files: [file] };
    try {
      if (navigator.canShare?.(data)) await navigator.share(data);
      else await navigator.share({ title: data.title, text: data.text, url: result.url });
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/70 p-3 backdrop-blur-sm sm:place-items-center" role="dialog" aria-modal="true" aria-label="Publish and share proof" onClick={onClose}>
      <div className="glass-panel animate-rise max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Publish & share</p>
            <p className="font-mono text-lg font-semibold text-verified">{p.proofId}</p>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {phase.step === "confirm" && (
            <>
              <p className="text-sm leading-relaxed text-white/70">
                This registers the proof on the public VeriPulse ledger and creates a certificate link, a QR code and a shareable
                Authenticity Seal image. <b className="text-white">Your photo or audio is never uploaded.</b>
              </p>
              <div className="rounded-2xl border border-white/10 bg-black/30 p-4 text-sm">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Anyone with the link will see</p>
                <ul className="mt-2 grid gap-1 text-white/75 sm:grid-cols-2">
                  <li>Proof ID and SHA-256 fingerprint</li>
                  <li>Signature and public key</li>
                  <li>Capture time ({new Date(p.capturedAtMs).toLocaleString()})</li>
                  <li>File name: {p.fileName}</li>
                  <li className="sm:col-span-2">Device: {p.device.platform} · {p.device.timeZone} · browser details</li>
                </ul>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => void publish()}>
                  <ShieldCheck className="size-4" /> Publish & create link
                </Button>
                <Button onClick={onClose}>Cancel</Button>
              </div>
            </>
          )}

          {phase.step === "working" && (
            <p className="flex items-center gap-3 text-sm text-white/70">
              <Loader2 className="size-5 animate-spin text-cyan" /> Registering the hash and drawing your seal…
            </p>
          )}

          {phase.step === "error" && (
            <div className="space-y-3">
              <p className="rounded-2xl border border-crimson/40 bg-crimson/10 p-4 text-sm text-crimson">Couldn&apos;t publish: {phase.message}</p>
              <Button onClick={() => void publish()}>Try again</Button>
            </div>
          )}

          {phase.step === "done" && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {phase.result.source === "cloud" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-emerald/10 px-2.5 py-1 font-semibold text-emerald">
                    <Cloud className="size-3.5" /> On the public ledger
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 font-semibold text-gold">
                    <HardDrive className="size-3.5" /> Local ledger · proof travels inside the link
                  </span>
                )}
                {phase.result.existed && phase.result.proof.id !== p.proofId && (
                  <span className="text-white/55">This exact file was already registered as {phase.result.proof.id}; sharing that certificate.</span>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/40 p-2 pl-4">
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-cyan">{phase.result.url}</span>
                <CopyButton value={phase.result.url} label="Copy link" />
                <a href={phase.result.url} target="_blank" rel="noreferrer" className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Open certificate">
                  <ExternalLink className="size-4" />
                </a>
              </div>

              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={phase.cardUrl} alt="VeriPulse Authenticity Seal" className="w-full rounded-2xl border border-white/10" />
                <div className="flex flex-col items-center gap-2 sm:w-44">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={phase.qr} alt="QR code for the certificate" className="size-40 rounded-xl bg-white p-1.5" />
                  <p className="text-center text-[11px] text-white/45">Scan to open the certificate</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => downloadBlob(phase.card, `${phase.result.proof.id}-veripulse-seal.png`)}>
                  <Download className="size-4" /> Download seal PNG
                </Button>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <Button onClick={() => void nativeShare(phase.result, phase.card)}>
                    <Share2 className="size-4" /> Share…
                  </Button>
                )}
              </div>

              <p className="flex gap-2 rounded-2xl border border-gold/25 bg-gold/5 p-3 text-xs leading-relaxed text-white/65">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold" />
                Post the seal image anywhere. To let someone verify the media itself, send them the original file unchanged. WhatsApp,
                X and most social apps re-compress photos and audio, which changes the hash. On WhatsApp, attach it as a Document.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
