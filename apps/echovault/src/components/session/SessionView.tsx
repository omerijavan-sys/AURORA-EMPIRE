"use client";

import { AlertCircle, ArrowLeft, AudioLines, Cloud, Globe, Loader2, Pencil, RefreshCw, Trash2, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { EngineCard } from "@/components/engine/EngineCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatBytes, relativeDate } from "@/lib/download";
import { formatClock } from "@/lib/transcript";
import { deleteSession } from "@/lib/vault/actions";
import { useSession, useVaultReady, vault } from "@/lib/vault/db";
import { engine, useEngine } from "@/lib/whisper/engine";
import { AudioPlayer, type PlayerHandle } from "./AudioPlayer";
import { ExportMenu } from "./ExportMenu";
import { ShareDialog } from "./ShareDialog";
import { StudyPanel } from "./StudyPanel";
import { TranscriptView } from "./TranscriptView";

export function SessionView({ id, onBack }: { id: string; onBack: () => void }) {
  const session = useSession(id);
  const { ready } = useVaultReady();
  const { job, queue, status } = useEngine();
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const player = useRef<PlayerHandle>(null);
  const hasAudio = session?.hasAudio ?? false;

  useEffect(() => {
    if (!hasAudio) return;
    let url: string | null = null;
    let alive = true;
    void vault.audio(id).then((blob) => {
      if (!alive || !blob) return;
      url = URL.createObjectURL(blob);
      setAudioUrl(url);
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
      setAudioUrl(null);
    };
  }, [id, hasAudio]);

  const onTime = useCallback((t: number) => setTime(t), []);
  const seek = useCallback((sec: number) => player.current?.seek(sec), []);

  if (!session) {
    return (
      <div className="glass-panel mx-auto max-w-md rounded-3xl p-8 text-center">
        {ready ? (
          <>
            <p className="text-sm text-white/60">This session isn&apos;t in your vault on this device.</p>
            <Button className="mt-4" onClick={onBack}>
              <ArrowLeft className="size-4" /> Back
            </Button>
          </>
        ) : (
          <Loader2 className="mx-auto size-6 animate-spin text-white/40" />
        )}
      </div>
    );
  }

  const isJob = job?.sessionId === id;
  const queued = queue.includes(id);
  const working = session.status === "transcribing" || isJob || queued;
  const pct = Math.round((session.progress ?? 0) * 100);
  const liveLabel = !isJob
    ? "Waiting for the engine…"
    : job.phase === "decoding"
      ? "Decoding audio…"
      : status.state === "downloading"
        ? "Downloading the model (first run only)…"
        : job.windows
          ? `Listening to part ${Math.min(job.window + 1, job.windows)} of ${job.windows}…`
          : "Listening…";

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex flex-wrap items-start gap-3">
        <button type="button" onClick={onBack} className="glass grid size-10 shrink-0 place-items-center rounded-full text-white/70 hover:text-white" aria-label="Back">
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          {editing ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = String(new FormData(e.currentTarget).get("title") ?? "").trim();
                if (v) void vault.update(id, { title: v.slice(0, 140), titleEdited: true });
                setEditing(false);
              }}
            >
              <input
                name="title"
                defaultValue={session.title}
                autoFocus
                maxLength={140}
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-xl font-semibold outline-none focus:border-cyan/50"
                onBlur={(e) => e.currentTarget.form?.requestSubmit()}
              />
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setEditing(false)} className="text-white/50" aria-label="Cancel">
                <X className="size-5" />
              </button>
            </form>
          ) : (
            <button type="button" onClick={() => setEditing(true)} className="group flex max-w-full items-center gap-2 text-left">
              <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{session.title}</h1>
              <Pencil className="size-4 shrink-0 text-white/30 group-hover:text-white/70" />
            </button>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/45">
            <span>{new Date(session.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>·<span>{formatClock(session.durationSec)}</span>
            {session.audioBytes ? <>· <span>{formatBytes(session.audioBytes)}</span></> : null}
            {session.notes && <>· <span>{session.notes.stats.words.toLocaleString()} words</span></>}
            {session.engine && (
              <>
                · <span>transcribed on {session.engine.device === "webgpu" ? "WebGPU" : "CPU"} in {(session.engine.ms / 1000).toFixed(1)} s</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {session.status === "done" && (
            <>
              <ExportMenu session={session} />
              <Button variant="gold" onClick={() => setSharing(true)}>
                <Globe className="size-4" /> {session.share ? "Shared" : "Share Notes"}
              </Button>
            </>
          )}
          {confirmDelete ? (
            <span className="flex items-center gap-1.5">
              <Button variant="danger" onClick={() => void deleteSession(id).then(onBack)}>
                Delete forever
              </Button>
              <Button onClick={() => setConfirmDelete(false)}>Keep</Button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="glass grid size-10 place-items-center rounded-full text-white/55 hover:text-crimson" aria-label="Delete session">
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* player */}
      {audioUrl ? (
        <AudioPlayer ref={player} src={audioUrl} fallbackDuration={session.durationSec} onTime={onTime} />
      ) : !hasAudio ? (
        <div className="glass flex items-center gap-3 rounded-full px-4 py-3 text-xs text-white/55">
          <Cloud className="size-4 text-emerald" /> Synced from another device. The audio stays on the device that recorded it; the text is all here.
        </div>
      ) : null}

      {/* status */}
      {working && (
        <div className="glass-panel rounded-3xl p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl border border-cyan/30 bg-cyan/10 text-cyan">
              <AudioLines className="size-5 animate-pulse" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{queued ? "Queued" : "Transcribing on this device"}</p>
              <p className="text-xs text-white/50">{queued ? "Another session is being transcribed first." : liveLabel}</p>
            </div>
            <span className="font-mono text-sm tabular-nums text-cyan">{pct}%</span>
            <Button className="!px-3 !py-2 text-xs" onClick={() => engine.cancel(id)}>
              Cancel
            </Button>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
            {pct > 0 ? (
              <div className="h-full rounded-full bg-gradient-to-r from-cyan to-emerald shadow-[0_0_14px_rgb(6_182_212/0.7)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
            ) : (
              <div className="shimmer animate-shimmer h-full w-full bg-cyan/30" />
            )}
          </div>
          {status.state === "downloading" && (
            <div className="mt-4">
              <EngineCard compact />
            </div>
          )}
        </div>
      )}

      {session.status === "new" && !working && (
        <div className="glass-panel flex flex-wrap items-center gap-4 rounded-3xl p-5">
          <Wand2 className="size-6 text-cyan" />
          <p className="min-w-0 flex-1 text-sm text-white/65">Not transcribed yet. Whisper runs entirely in this browser; nothing is uploaded.</p>
          <Button variant="primary" disabled={!hasAudio} onClick={() => void engine.transcribe(id)}>
            <Wand2 className="size-4" /> Transcribe on this device
          </Button>
        </div>
      )}

      {session.status === "error" && !working && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-crimson/40 bg-crimson/10 p-5 text-sm text-crimson">
          <AlertCircle className="size-5 shrink-0" />
          <p className="min-w-0 flex-1">Transcription failed: {session.error}</p>
          {hasAudio && (
            <Button variant="danger" onClick={() => void engine.transcribe(id)}>
              <RefreshCw className="size-4" /> Try again
            </Button>
          )}
        </div>
      )}

      {/* content */}
      {(session.segments.length > 0 || working) && (
        <div className="grid items-start gap-5 lg:grid-cols-[1.1fr_1fr]">
          <TranscriptView
            segments={session.segments}
            time={time}
            onSeek={seek}
            canSeek={Boolean(audioUrl)}
            live={working ? { partial: isJob ? job.partial : "", label: liveLabel } : null}
          />
          {session.notes ? (
            <div className="space-y-3 lg:sticky lg:top-24">
              <StudyPanel
                notes={session.notes}
                onSeek={audioUrl ? seek : undefined}
                checked={session.checkedActions}
                onToggle={(i) => {
                  const cur = new Set(session.checkedActions ?? []);
                  if (cur.has(i)) cur.delete(i);
                  else cur.add(i);
                  void vault.update(id, { checkedActions: [...cur].sort((a, b) => a - b) });
                }}
              />
              <div className="flex flex-wrap items-center gap-2 px-1 text-[11px] text-white/35">
                <Badge tone="done">On-device notes</Badge>
                Generated in your browser from the transcript with extractive heuristics: no language model, no server. Updated {relativeDate(session.updatedAt)}.
              </div>
            </div>
          ) : (
            <div className="glass-panel grid min-h-48 place-items-center rounded-3xl p-6 text-center text-sm text-white/45">
              <span>
                <Loader2 className="mx-auto mb-2 size-5 animate-spin text-gold" />
                Study notes appear as soon as the transcript is complete.
              </span>
            </div>
          )}
        </div>
      )}

      {session.status === "done" && hasAudio && (
        <p className="text-center text-[11px] text-white/30">
          Not quite right?{" "}
          <button type="button" className="underline underline-offset-2 hover:text-white/60" onClick={() => void engine.transcribe(id)}>
            Transcribe again
          </button>
        </p>
      )}

      {sharing && <ShareDialog session={session} onClose={() => setSharing(false)} />}
    </div>
  );
}
