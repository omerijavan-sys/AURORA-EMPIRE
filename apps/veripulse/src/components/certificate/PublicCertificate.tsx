"use client";

import { BadgeCheck, CircleCheck, Cloud, Eye, FileQuestion, Fingerprint, HardDrive, KeyRound, Link2, Loader2, ShieldX, Smartphone, Timer, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/shell/Logo";
import { Badge } from "@/components/ui/Badge";
import { CopyButton } from "@/components/ui/CopyButton";
import { Dropzone } from "@/components/verify/Dropzone";
import { sha256Blob } from "@/lib/crypto";
import { safeEqual } from "@/lib/crypto/encoding";
import { formatBytes, formatTimestamp } from "@/lib/format";
import { checkLedgerProof, lookupProof, type LookupResult } from "@/lib/ledger";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type State =
  | { phase: "loading" }
  | { phase: "missing"; id: string | null }
  | { phase: "error"; message: string }
  | { phase: "ready"; found: LookupResult; valid: boolean };

type FileCheck = { phase: "hashing"; name: string } | { phase: "done"; name: string; size: number; sha256: string; match: boolean };

/** Reads the proof ID from /verify/<id>, ?id=<id>, or the route param (static export serves one shell for every ID). */
function resolveId(initial: string | null): string | null {
  const fromPath = window.location.pathname.replace(/\/+$/, "").match(/\/verify\/([^/]+)$/)?.[1];
  const candidate = (fromPath && fromPath !== "_" ? decodeURIComponent(fromPath) : null) ?? new URLSearchParams(window.location.search).get("id") ?? initial;
  return candidate ? candidate.trim().toUpperCase() : null;
}

function Field({ icon: Icon, label, children, copy }: { icon: typeof Timer; label: string; children: React.ReactNode; copy?: string }) {
  return (
    <div className="flex items-start gap-3 border-t border-white/5 py-3.5 first:border-t-0">
      <Icon className="mt-0.5 size-4 shrink-0 text-white/35" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{label}</p>
        <div className="mt-1 break-all text-[13px] leading-snug text-white/85">{children}</div>
      </div>
      {copy && <CopyButton value={copy} />}
    </div>
  );
}

export function PublicCertificate({ initialId = null }: { initialId?: string | null }) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [check, setCheck] = useState<FileCheck | null>(null);

  useEffect(() => {
    const id = resolveId(initialId);
    if (!id) return setState({ phase: "missing", id: null });
    const token = new URLSearchParams(window.location.hash.slice(1)).get("p");
    lookupProof(id, token)
      .then(async (found) => {
        if (!found) return setState({ phase: "missing", id });
        const { valid } = await checkLedgerProof(found.proof);
        setState({ phase: "ready", found, valid });
      })
      .catch((e: Error) => setState({ phase: "error", message: e.message }));
  }, [initialId]);

  const verifyFile = async (files: File[]) => {
    const file = files[0];
    if (!file || state.phase !== "ready") return;
    setCheck({ phase: "hashing", name: file.name });
    const sha256 = await sha256Blob(file);
    setCheck({ phase: "done", name: file.name, size: file.size, sha256, match: safeEqual(sha256, state.found.proof.sha256) });
  };

  return (
    <div className="relative min-h-dvh">
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-drift absolute -left-40 -top-40 size-[34rem] rounded-full bg-emerald/10 blur-[120px]" />
        <div className="animate-drift absolute -right-40 top-1/3 size-[30rem] rounded-full bg-cyan/10 blur-[120px] [animation-delay:-8s]" />
        <div className="absolute bottom-0 left-1/3 size-[22rem] rounded-full bg-gold/5 blur-[120px]" />
      </div>

      <header className="glass sticky top-0 z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <a href={`${base}/`} aria-label="Open VeriPulse">
            <Logo />
          </a>
          <a href={`${base}/#capture`} className="rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-white/80 hover:bg-white/10">
            Capture your own proof
          </a>
        </div>
      </header>

      <main className="relative mx-auto max-w-3xl space-y-6 px-4 pb-20 pt-8">
        {state.phase === "loading" && (
          <div className="glass-panel flex items-center gap-3 rounded-3xl p-6 text-sm text-white/70">
            <Loader2 className="size-5 animate-spin text-cyan" /> Looking up the certificate and checking its signature…
          </div>
        )}

        {(state.phase === "missing" || state.phase === "error") && (
          <div className="glass-panel rounded-3xl p-8 text-center">
            <FileQuestion className="mx-auto size-10 text-white/40" />
            <h1 className="mt-3 text-xl font-semibold">{state.phase === "error" ? "This certificate link is damaged" : "Certificate not found"}</h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-white/55">
              {state.phase === "error"
                ? state.message
                : state.id
                  ? `No proof ${state.id} is on this ledger, and the link doesn't carry one. Check the link with whoever sent it.`
                  : "This link has no proof ID."}
            </p>
          </div>
        )}

        {state.phase === "ready" && <Certificate found={state.found} valid={state.valid} />}

        {state.phase === "ready" && (
          <section className="glass-panel rounded-3xl p-5 sm:p-6">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Got the file on WhatsApp or social media?</p>
            <h2 className="mt-1 text-lg font-semibold">Verify Original File Against This Certificate</h2>
            <p className="mt-1 text-sm text-white/55">
              Your file is fingerprinted here in your browser and never uploaded. If even one pixel or byte was changed, the fingerprint
              won&apos;t match.
            </p>
            <div className="mt-4">
              <Dropzone onFiles={(f) => void verifyFile(f)} compact={Boolean(check)} title="Drop the photo or audio file you received" />
            </div>
            {check?.phase === "hashing" && (
              <p className="mt-4 flex items-center gap-2 text-sm text-white/60">
                <Loader2 className="size-4 animate-spin text-cyan" /> Fingerprinting {check.name}…
              </p>
            )}
            {check?.phase === "done" && (
              <div className={`animate-rise mt-4 rounded-3xl border p-5 ${check.match ? "glow-verified border-emerald/40 bg-emerald/10" : "glow-tampered border-crimson/40 bg-crimson/10"}`}>
                <div className="flex items-start gap-3">
                  {check.match ? <CircleCheck className="size-7 shrink-0 text-emerald" /> : <ShieldX className="size-7 shrink-0 text-crimson" />}
                  <div className="min-w-0">
                    <p className={`text-lg font-bold tracking-tight ${check.match ? "text-verified" : "text-crimson"}`}>
                      {check.match ? "100% MATCH · UNEDITED ORIGINAL" : "NO MATCH · NOT THE CERTIFIED FILE"}
                    </p>
                    <p className="mt-1 text-sm text-white/65">
                      {check.match
                        ? `${check.name} is byte-for-byte the file that was signed${state.valid ? "" : ", but the certificate's signature failed, so treat the record with caution"}.`
                        : `${check.name} (${formatBytes(check.size)}) differs from the certified file. It may be edited, a different file, or a re-compressed copy: WhatsApp and social apps re-encode media unless it's sent as a document.`}
                    </p>
                    <p className="mt-2 break-all font-mono text-[11px] text-white/45">your file: {check.sha256}</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function Certificate({ found, valid }: { found: LookupResult; valid: boolean }) {
  const { proof, source } = found;
  const sourceBadge =
    source === "cloud" ? (
      <Badge tone="verified" icon={Cloud}>Public ledger</Badge>
    ) : source === "link" ? (
      <Badge tone="hardware" icon={Link2}>Proof carried in link</Badge>
    ) : (
      <Badge tone="hardware" icon={HardDrive}>This browser&apos;s ledger</Badge>
    );

  return (
    <article className={`glass-panel animate-rise relative overflow-hidden rounded-[32px] ${valid ? "glow-verified" : "glow-tampered"}`}>
      <div className={`pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b ${valid ? "from-emerald/15" : "from-crimson/20"} to-transparent`} />
      <div className="relative border-b border-white/10 p-6 text-center sm:p-8">
        <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-white/45">Certificate of authenticity</p>
        <div className={`mx-auto mt-4 grid size-16 place-items-center rounded-2xl border ${valid ? "border-emerald/40 bg-emerald/10" : "border-crimson/40 bg-crimson/10"}`}>
          {valid ? <BadgeCheck className="size-8 text-emerald" /> : <ShieldX className="size-8 text-crimson" />}
        </div>
        <h1 className={`mt-4 text-2xl font-bold tracking-tight sm:text-3xl ${valid ? "text-verified" : "text-crimson"}`}>
          {valid ? "CRYPTOGRAPHICALLY VALID" : "SIGNATURE INVALID"}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/55">
          {valid
            ? "The ECDSA P-256 signature was re-checked in your browser just now against the public key on this certificate."
            : "The signature on this record doesn't verify. Don't trust this certificate."}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {sourceBadge}
          {proof.liveCapture ? <Badge tone="hardware" icon={Smartphone}>Live capture · device-signed</Badge> : <Badge>Sealed file</Badge>}
        </div>
      </div>

      <div className="relative grid gap-px border-b border-white/10 bg-white/5 sm:grid-cols-3">
        <div className="bg-charcoal/80 p-5 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Trust score</p>
          <p className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${proof.trustScore === 100 ? "text-gold" : "text-white"}`}>
            {proof.trustScore === null ? "—" : `${proof.trustScore}%`}
          </p>
          <p className="mt-1 text-[11px] text-white/40">{proof.liveCapture ? "Signed at capture" : proof.trustScore === null ? "Not assessed" : "Publisher's forensic estimate"}</p>
        </div>
        <div className="bg-charcoal/80 p-5 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Times verified</p>
          <p className="mt-1 flex items-center justify-center gap-2 font-mono text-3xl font-semibold tabular-nums">
            <Eye className="size-5 text-cyan" />
            {proof.verifiedCount ?? "—"}
          </p>
          <p className="mt-1 text-[11px] text-white/40">{source === "cloud" ? "Live from the ledger" : "Counted in this browser"}</p>
        </div>
        <div className="bg-charcoal/80 p-5 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Signed</p>
          <p className="mt-1 text-sm font-semibold">{new Date(proof.capturedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</p>
          <p className="mt-1 font-mono text-[11px] text-white/50">{formatTimestamp(new Date(proof.capturedAt).getTime()).split(" · ")[1]}</p>
        </div>
      </div>

      <div className="relative px-6 py-2">
        <Field icon={BadgeCheck} label="Proof ID" copy={proof.id}>
          <span className="font-mono text-base font-semibold text-verified">{proof.id}</span>
        </Field>
        <Field icon={Fingerprint} label="SHA-256 fingerprint" copy={proof.sha256}>
          <span className="font-mono">{proof.sha256}</span>
        </Field>
        <Field icon={KeyRound} label="ECDSA P-256 signature">
          <span className={`mr-2 font-semibold ${valid ? "text-emerald" : "text-crimson"}`}>{valid ? "CRYPTOGRAPHICALLY VALID" : "INVALID"}</span>
          <span className="font-mono text-[11px] text-white/45">{proof.signature}</span>
        </Field>
        <Field icon={Timer} label="Timestamp (signed)">
          <span className="font-mono">{proof.capturedAt}</span>
        </Field>
        <Field icon={Smartphone} label="Media & device">
          {proof.mediaType}
          {proof.deviceSummary ? ` · ${proof.deviceSummary}` : ""}
        </Field>
      </div>

      <p className="relative flex gap-2 border-t border-white/10 px-6 py-4 text-[11px] leading-relaxed text-white/40">
        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
        This certificate proves the file with this fingerprint hasn&apos;t changed since it was signed. The signing key is created per
        capture in the publisher&apos;s browser, so it doesn&apos;t identify a person, and &quot;live capture&quot; is attested by the
        publishing device.
        {source === "link" && " This record wasn't found on a public ledger; the proof came from the link itself."}
      </p>
    </article>
  );
}
