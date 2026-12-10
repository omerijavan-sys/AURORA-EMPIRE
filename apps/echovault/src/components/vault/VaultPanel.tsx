"use client";

import { Archive, HardDrive, Mic, Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { SectionTitle } from "@/components/ui/Panel";
import { Button } from "@/components/ui/Button";
import { formatBytes } from "@/lib/download";
import { useSessions, useVaultReady, vault } from "@/lib/vault/db";
import { matchesQuery } from "@/lib/vault/types";
import { SessionCard } from "./SessionCard";
import { SyncCard } from "./SyncCard";

export function VaultPanel({ onOpen, onRecord }: { onOpen: (id: string) => void; onRecord: () => void }) {
  const sessions = useSessions();
  const { ready, error } = useVaultReady();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const results = useMemo(() => sessions.filter((s) => matchesQuery(s, deferred)), [sessions, deferred]);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  useEffect(() => {
    void vault.usage().then(setUsage);
  }, [sessions.length]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <SectionTitle eyebrow="Offline vault" title="Your sessions">
          Everything is stored in this browser&apos;s IndexedDB. Search looks through titles, full transcripts, keywords and defined terms.
        </SectionTitle>
        <label className="glass sticky top-[72px] z-20 flex items-center gap-3 rounded-full px-4 py-3">
          <Search className="size-4 text-white/45" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search every word you've recorded…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"
            aria-label="Search the vault"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-white/45 hover:text-white">
              <X className="size-4" />
            </button>
          )}
        </label>

        {error && <p className="mt-4 rounded-2xl border border-crimson/40 bg-crimson/10 p-3 text-sm text-crimson">Couldn&apos;t open local storage: {error}</p>}

        <div className="mt-4 space-y-3">
          {results.map((s) => (
            <SessionCard key={s.id} session={s} query={deferred} onOpen={() => onOpen(s.id)} />
          ))}
          {ready && !sessions.length && (
            <div className="glass-panel flex flex-col items-center gap-3 rounded-3xl p-10 text-center">
              <Archive className="size-8 text-white/30" />
              <p className="text-sm text-white/60">No sessions yet. Record something or drop an audio file to get started.</p>
              <Button variant="primary" onClick={onRecord}>
                <Mic className="size-4" /> Start recording
              </Button>
            </div>
          )}
          {ready && sessions.length > 0 && !results.length && <p className="p-6 text-center text-sm text-white/45">Nothing matches “{deferred}”.</p>}
        </div>
      </div>

      <aside className="space-y-4">
        <SyncCard />
        {usage && usage.quota > 0 && (
          <div className="glass-panel rounded-3xl p-5">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <HardDrive className="size-4 text-white/60" /> Storage on this device
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-cyan to-emerald" style={{ width: `${Math.max(1, Math.min(100, (usage.used / usage.quota) * 100))}%` }} />
            </div>
            <p className="mt-2 text-xs text-white/45">
              {formatBytes(usage.used)} used of {formatBytes(usage.quota)} available · {sessions.length} session{sessions.length === 1 ? "" : "s"}
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
