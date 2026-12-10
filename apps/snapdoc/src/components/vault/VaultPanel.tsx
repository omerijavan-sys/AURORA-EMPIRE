"use client";

import { FileSpreadsheet, FileText, Gavel, HardDrive, KeyRound, Lock, Pin, Receipt, ScanLine, Search, ShieldCheck, TriangleAlert, Unlock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { SectionTitle } from "@/components/ui/Panel";
import { downloadText, formatBytes, relativeDate } from "@/lib/download";
import { formatMoney } from "@/lib/intel/text";
import { expensesCsv, spendSummary } from "@/lib/vault/csv";
import { useVault, vault } from "@/lib/vault/db";
import { searchDocs, snippet, type KindFilter } from "@/lib/vault/search";
import type { DocRecord } from "@/lib/vault/types";
import { SyncCard } from "./SyncCard";

const FILTERS: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "receipt", label: "Receipts" },
  { id: "contract", label: "Contracts" },
  { id: "general", label: "Other" },
];

export function VaultPanel({ onOpen, onScan }: { onOpen: (id: string) => void; onScan: () => void }) {
  const v = useVault();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const results = useMemo(() => searchDocs(v.docs, q, kind), [v.docs, q, kind]);
  const spend = useMemo(() => spendSummary(v.docs), [v.docs]);
  const receipts = v.docs.filter((d) => d.expense).length;

  return (
    <div className="space-y-5">
      <SectionTitle eyebrow="Encrypted Vault" title="Your documents">
        Everything is stored encrypted in this browser. Search finds any word in any scan.
      </SectionTitle>

      {spend.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {spend.slice(0, 3).map((s) => (
            <div key={s.currency ?? "-"} className="glass-panel rounded-3xl p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Expenses {s.currency ? `in ${s.currency}` : ""}</p>
              <p className="text-gold-glow mt-1 text-2xl font-semibold tabular-nums">{formatMoney(s.total, s.currency)}</p>
              <p className="text-xs text-white/50">
                {s.count} receipt{s.count === 1 ? "" : "s"} · {formatMoney(s.thisMonth, s.currency)} this month
              </p>
              <div className="mt-3 space-y-1.5">
                {s.byCategory.slice(0, 4).map((c) => (
                  <div key={c.category} className="text-[11px]">
                    <div className="flex justify-between text-white/60">
                      <span>{c.category}</span>
                      <span className="tabular-nums">{formatMoney(c.total, s.currency)}</span>
                    </div>
                    <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-gold/80" style={{ width: `${(c.total / s.total) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="glass flex min-w-0 flex-1 items-center gap-2 rounded-full px-4 py-2.5">
          <Search className="size-4 shrink-0 text-white/40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search text, shops, parties, amounts…" aria-label="Search documents" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35" />
        </label>
        <div className="flex gap-1 overflow-x-auto rounded-full border border-white/10 bg-white/5 p-1">
          {FILTERS.map((f) => (
            <button key={f.id} onClick={() => setKind(f.id)} aria-pressed={kind === f.id} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${kind === f.id ? "bg-white/12 text-white" : "text-white/55"}`}>
              {f.label}
            </button>
          ))}
        </div>
        <Button variant="gold" disabled={!receipts} onClick={() => downloadText(expensesCsv(v.docs), `snapdoc-expenses-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv")}>
          <FileSpreadsheet className="size-4" />
          Export CSV
        </Button>
      </div>

      {v.status === "loading" ? (
        <p className="text-sm text-white/40">Opening the vault…</p>
      ) : results.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((d) => (
            <li key={d.id}>
              <DocCard doc={d} q={q} onOpen={() => onOpen(d.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="glass-panel rounded-3xl p-8 text-center">
          <p className="text-white/60">{v.docs.length ? "Nothing matches that search." : "No documents yet."}</p>
          {!v.docs.length && (
            <Button variant="primary" className="mt-4" onClick={onScan}>
              <ScanLine className="size-4" />
              Scan your first document
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <SecurityCard />
        <SyncCard />
      </div>
    </div>
  );
}

function DocCard({ doc, q, onOpen }: { doc: DocRecord; q: string; onOpen: () => void }) {
  const i = doc.insights;
  const risk = i?.kind === "receipt" ? i.alerts.some((a) => a.level === "risk") : i?.kind === "contract" ? i.redFlags.some((f) => f.severity === "high") : false;
  return (
    <button onClick={onOpen} className={`glass-panel group flex w-full gap-3 rounded-3xl p-3 text-left transition hover:bg-white/[0.07] ${risk ? "border-crimson/40" : ""}`}>
      <span className="relative block h-28 w-20 shrink-0 overflow-hidden rounded-xl bg-white/5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {doc.thumb ? <img src={doc.thumb} alt="" className="size-full object-cover" /> : <FileText className="absolute inset-0 m-auto size-6 text-white/25" />}
        {doc.pages.length > 1 && <span className="absolute bottom-1 right-1 rounded-full bg-black/70 px-1.5 text-[10px] tabular-nums">{doc.pages.length}</span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-1.5">
          <span className="line-clamp-2 flex-1 text-sm font-semibold">{doc.title}</span>
          {doc.pinned && <Pin className="size-3.5 shrink-0 text-gold" />}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {i?.kind === "receipt" && (
            <Badge tone="gold" icon={Receipt}>
              {i.total !== null ? formatMoney(i.total, i.currency) : i.docType}
            </Badge>
          )}
          {i?.kind === "contract" && (
            <Badge tone={i.redFlags.length ? "live" : "ai"} icon={Gavel}>
              {i.redFlags.length ? `${i.redFlags.length} flag${i.redFlags.length === 1 ? "" : "s"}` : i.docType}
            </Badge>
          )}
          {risk && <TriangleAlert className="size-4 text-crimson" aria-label="Needs attention" />}
          {doc.ocr === "running" && <Badge tone="ai">Reading…</Badge>}
        </span>
        <span className="mt-1.5 line-clamp-2 block text-xs text-white/45">{doc.text ? snippet(doc.text, q, 50) : "No text yet"}</span>
        <span className="mt-1 block text-[11px] text-white/35">{relativeDate(doc.createdAt)}</span>
      </span>
    </button>
  );
}

function SecurityCard() {
  const v = useVault();
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [dialog, setDialog] = useState(false);
  const [code, setCode] = useState("");
  const [code2, setCode2] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void vault.usage().then(setUsage);
    void navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  }, [v.docs.length]);

  return (
    <div className="glass-panel rounded-3xl p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-gold/30 bg-gold/10 text-gold">
          <ShieldCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Vault security</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/50">
            {v.backend === "indexeddb"
              ? "Pages, text and totals are encrypted with AES-256-GCM before they are saved. Add a passcode so nobody can open them on this device without it."
              : "Encryption is unavailable in this browser mode."}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {v.backend === "indexeddb" &&
          (v.hasPasscode ? (
            <>
              <Button onClick={() => vault.lock()}>
                <Lock className="size-4" />
                Lock now
              </Button>
              <Button onClick={() => setDialog(true)}>
                <KeyRound className="size-4" />
                Change passcode
              </Button>
              <Button variant="danger" onClick={() => void vault.removePasscode()}>
                <Unlock className="size-4" />
                Remove passcode
              </Button>
            </>
          ) : (
            <Button variant="gold" onClick={() => setDialog(true)}>
              <KeyRound className="size-4" />
              Set a passcode
            </Button>
          ))}
        {persisted === false && (
          <Button onClick={() => void vault.persist().then(setPersisted)} title="Ask the browser not to clear the vault when space runs low">
            <HardDrive className="size-4" />
            Keep storage
          </Button>
        )}
      </div>
      {usage && (
        <p className="mt-3 text-[11px] text-white/40">
          Using {formatBytes(usage.used)}
          {usage.quota ? ` of ${formatBytes(usage.quota)} available` : ""}
          {persisted ? " · protected from automatic clean-up" : ""}
        </p>
      )}
      {dialog && (
        <Dialog title={v.hasPasscode ? "Change passcode" : "Set a passcode"} onClose={() => setDialog(false)}>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              if (code !== code2) return setError("The two passcodes don't match");
              try {
                await vault.setPasscode(code);
                setDialog(false);
                setCode("");
                setCode2("");
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          >
            <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="New passcode (4+ characters)" autoComplete="new-password" aria-label="New passcode" className="w-full rounded-full border border-white/10 bg-black/40 px-4 py-2.5 outline-none focus:border-gold/50" />
            <input type="password" value={code2} onChange={(e) => setCode2(e.target.value)} placeholder="Repeat it" autoComplete="new-password" aria-label="Repeat passcode" className="w-full rounded-full border border-white/10 bg-black/40 px-4 py-2.5 outline-none focus:border-gold/50" />
            <p className="text-xs text-white/45">If you forget it, your documents can&apos;t be recovered. Nobody, including us, can reset it.</p>
            {error && <p className="text-sm text-crimson">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button onClick={() => setDialog(false)}>Cancel</Button>
              <Button variant="primary" type="submit" disabled={code.length < 4}>
                Save passcode
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
