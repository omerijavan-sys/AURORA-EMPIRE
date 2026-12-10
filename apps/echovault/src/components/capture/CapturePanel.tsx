"use client";

import { ArrowRight, Lock } from "lucide-react";
import { EngineCard } from "@/components/engine/EngineCard";
import { SessionCard } from "@/components/vault/SessionCard";
import { useSessions } from "@/lib/vault/db";
import { Dropzone } from "./Dropzone";
import { Recorder } from "./Recorder";

export function CapturePanel({ onOpen, onVault }: { onOpen: (id: string) => void; onVault: () => void }) {
  const sessions = useSessions();
  return (
    <div className="space-y-6">
      <header className="max-w-3xl">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40">
          <Lock className="size-3.5" /> Private by design
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">
          Record it. <span className="text-verified">Transcribe it locally.</span> <span className="text-gold-glow">Study smarter.</span>
        </h1>
        <p className="mt-3 hidden text-sm leading-relaxed text-white/55 sm:block">
          EchoVault runs Whisper inside your browser, then turns the transcript into a summary, action items, key definitions and flashcards. Your
          recordings never touch a server.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Recorder onSaved={onOpen} />
        <div className="flex flex-col gap-5">
          <Dropzone onSaved={onOpen} />
          <EngineCard />
        </div>
      </div>

      {sessions.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white/70">Recent</h2>
            <button type="button" onClick={onVault} className="flex items-center gap-1 text-xs font-medium text-white/50 hover:text-white">
              Open vault <ArrowRight className="size-3.5" />
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {sessions.slice(0, 4).map((s) => (
              <SessionCard key={s.id} session={s} onOpen={() => onOpen(s.id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
