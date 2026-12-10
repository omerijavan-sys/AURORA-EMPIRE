"use client";

import { Archive, Camera, Loader2, Mic, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { ReceiptCard } from "@/components/receipt/ReceiptCard";
import { Button } from "@/components/ui/Button";
import { SectionTitle } from "@/components/ui/Panel";
import { createProof, type ProofReceipt } from "@/lib/crypto";
import { readDeviceInfo } from "@/lib/device";
import { downloadBlob } from "@/lib/download";
import { extensionFor } from "@/lib/format";
import { makeThumbnail } from "@/lib/thumbnail";
import { vault } from "@/lib/vault";
import { PhotoCapture, type Captured } from "./PhotoCapture";
import { VoiceRecorder } from "./VoiceRecorder";

type Mode = "photo" | "voice";

interface Result {
  receipt: ProofReceipt;
  blob: Blob;
  url: string;
}

function fileStamp(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}

export function CaptureStudio({ onOpenVault }: { onOpenVault: () => void }) {
  const [mode, setMode] = useState<Mode>("photo");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  const seal = async ({ blob, capturedAtMs }: Captured) => {
    setBusy(true);
    setError(null);
    try {
      const fileName = `veripulse-${mode}-${fileStamp(capturedAtMs)}.${extensionFor(blob.type)}`;
      const receipt = await createProof({ blob, kind: mode, fileName, device: readDeviceInfo(), capturedAtMs });
      vault.add(receipt, mode === "photo" ? await makeThumbnail(blob) : undefined);
      setResult({ receipt, blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(`Signing failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <SectionTitle eyebrow="Live Capture Studio" title="Capture it. Sign it. Prove it.">
        Media comes straight from your camera or microphone. The instant it exists, VeriPulse fingerprints every byte with SHA-256 and
        signs it with a one-time ECDSA P-256 key generated inside this browser.
      </SectionTitle>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="glass-panel rounded-3xl p-4 sm:p-5">
          {result ? (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-black">
                {result.receipt.payload.kind === "photo" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={result.url} alt="Signed capture" className="w-full object-contain" />
                ) : (
                  <div className="grid aspect-[4/3] place-items-center p-6">
                    <audio src={result.url} controls className="w-full" />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => setResult(null)}>
                  <Plus className="size-4" /> New capture
                </Button>
                <Button onClick={onOpenVault}>
                  <Archive className="size-4" /> Open vault
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-1 rounded-full border border-white/10 bg-white/5 p-1" role="tablist">
                {(
                  [
                    { id: "photo", label: "Photo", icon: Camera },
                    { id: "voice", label: "Voice note", icon: Mic },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    role="tab"
                    aria-selected={mode === m.id}
                    onClick={() => setMode(m.id)}
                    disabled={busy}
                    className={`flex items-center justify-center gap-2 rounded-full py-2 text-sm font-medium transition ${
                      mode === m.id ? "bg-white/12 text-white" : "text-white/50 hover:text-white"
                    }`}
                  >
                    <m.icon className="size-4" /> {m.label}
                  </button>
                ))}
              </div>
              {mode === "photo" ? <PhotoCapture onCapture={seal} busy={busy} /> : <VoiceRecorder onCapture={seal} busy={busy} />}
            </>
          )}
        </div>

        <div>
          {busy && (
            <div className="glass-panel flex items-center gap-3 rounded-3xl p-5 text-sm text-white/70">
              <Loader2 className="size-5 animate-spin text-cyan" /> Hashing and signing on this device…
            </div>
          )}
          {error && <div className="rounded-3xl border border-crimson/40 bg-crimson/10 p-5 text-sm text-crimson">{error}</div>}
          {result && !busy && (
            <ReceiptCard
              receipt={result.receipt}
              shareImage={result.receipt.payload.kind === "photo" ? result.blob : undefined}
              onDownloadMedia={() => downloadBlob(result.blob, result.receipt.payload.fileName)}
            />
          )}
          {!result && !busy && !error && <HowItWorks />}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    ["Capture", "Raw frame or audio straight from the sensor. No uploads, no gallery picks."],
    ["Fingerprint", "SHA-256 over every byte. Change one pixel and the hash changes completely."],
    ["Sign", "A fresh ECDSA P-256 key signs the hash, the millisecond timestamp and your device details."],
    ["Prove", "Share the file with its receipt. Anyone can verify it in their own browser, offline."],
  ];
  return (
    <div className="glass-panel rounded-3xl p-5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">What happens on capture</p>
      <ol className="mt-4 space-y-4">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 font-mono text-xs text-cyan">
              {i + 1}
            </span>
            <div>
              <p className="text-sm font-semibold">{t}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-white/50">{d}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
