"use client";

import { useCallback, useEffect, useState } from "react";
import { problem } from "@/lib/client/api";
import { cardBlob } from "@/lib/client/card";
import { load, save } from "@/lib/client/storage";
import { crushLink, inviteLink, OUTCOME_MESSAGE, shareImage, shareText } from "@/lib/client/share";
import { isUnlocked } from "@/lib/drops";
import { moderate } from "@/lib/moderation";
import { INVITES_PER_OPEN } from "@/lib/stats";
import type { Inbox, InboxNote } from "@/lib/types";
import { Heart } from "./art";
import { useNow, usePoll, useToast } from "./hooks";
import { NoteCard, type NoteActions } from "./note-card";
import { activityLine } from "./home";
import { timeAgo } from "@/lib/stats";

/** Where an inbox comes from: the server, or the labelled example kept on this phone. */
export interface InboxSource {
  load: () => Promise<Inbox>;
  open: (noteId: string) => Promise<InboxNote>;
  report: (noteId: string, reason: string, block: boolean) => Promise<unknown>;
  block: (noteId: string) => Promise<unknown>;
  remove: (noteId: string) => Promise<unknown>;
}

function Burst() {
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: 22 }, (_, i) => {
        const angle = (i / 22) * Math.PI * 2;
        const reach = 130 + (i % 4) * 45;
        return (
          <Heart
            key={i}
            fill={i % 3 ? "#FF2D55" : "#00D4FF"}
            style={{
              width: 22 + (i % 5) * 6,
              height: 22 + (i % 5) * 6,
              ["--x" as string]: `${Math.cos(angle) * reach}px`,
              ["--y" as string]: `${Math.sin(angle) * reach}px`,
            }}
          />
        );
      })}
    </div>
  );
}

function InviteMeter({ inbox, example, onInvite }: { inbox: Inbox; example: boolean; onInvite: () => void }) {
  const { credits, progress, invites } = inbox.stats;
  return (
    <section id="invite" className="panel space-y-3" aria-label="Invite friends to open notes">
      {credits > 0 ? (
        <>
          <p className="font-display text-2xl text-neon">
            You can open {credits} {credits === 1 ? "note" : "notes"}
          </p>
          <p className="text-mist">Pick a sealed note below.</p>
        </>
      ) : (
        <p className="font-display text-2xl">Invite 3 friends to open 1 note</p>
      )}
      <div className="flex items-center gap-3">
        <div
          className="flex gap-1"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={INVITES_PER_OPEN}
          aria-valuenow={progress}
          aria-label="Friends joined toward the next opening"
        >
          {Array.from({ length: INVITES_PER_OPEN }, (_, i) => (
            <Heart key={i} className="h-10 w-10" fill={i < progress ? "#FF2D55" : "#34254A"} />
          ))}
        </div>
        <p className="font-display text-3xl tabular-nums">
          {progress}/{INVITES_PER_OPEN}
        </p>
      </div>
      <button type="button" className="btn-pink w-full" onClick={onInvite}>
        Send my invite link
      </button>
      <p className="text-sm text-mist">
        A friend counts when they make their own link from yours, on their own phone. {invites} so far.
        {example ? " In this example, use the pretend friend button instead." : ""}
      </p>
    </section>
  );
}

function ReplyBox({ note, link, example, onClose, say }: { note: Extract<InboxNote, { locked: false }>; link: string; example: boolean; onClose: () => void; say: (m: string) => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="panel space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const verdict = moderate(reply, 120);
        if (!verdict.ok) return say(verdict.message);
        setBusy(true);
        try {
          const card = await cardBlob({ content: { kind: "reply", note: note.text, reply: verdict.text }, theme: "classic", link, example });
          say(OUTCOME_MESSAGE[await shareImage(card, "aurora-crush-reply.png", `Replying to my secret admirer 👀\n${link}`)]);
        } catch (found) {
          say(problem(found));
        }
        setBusy(false);
      }}
    >
      <label className="block font-extrabold">
        Your reply (their name is never put on the card)
        <textarea className="field mt-2 min-h-[90px]" value={reply} maxLength={120} onChange={(e) => setReply(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="btn-pink flex-1" disabled={busy || reply.trim().length < 2}>
          {busy ? "Drawing…" : "Share my reply card"}
        </button>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}

export function InboxView({
  source,
  linkHandle,
  example = false,
  empty,
  footer,
  refreshSignal = 0,
}: {
  source: InboxSource;
  /** Whose link goes on shared cards. */
  linkHandle: string;
  example?: boolean;
  empty?: React.ReactNode;
  footer?: (inbox: Inbox, reload: () => void) => React.ReactNode;
  refreshSignal?: number;
}) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [replying, setReplying] = useState("");
  const [burst, setBurst] = useState(0);
  const [guesses, setGuesses] = useState<Record<string, string>>({});
  const [card, setCard] = useState<Blob | null>(null);
  const now = useNow(30_000);
  const { show, toast } = useToast();

  const reload = useCallback(() => {
    source
      .load()
      .then((data) => {
        setInbox(data);
        setError("");
      })
      .catch((found) => setError(problem(found)));
  }, [source]);
  usePoll(reload, 15_000);
  useEffect(() => {
    if (refreshSignal) reload();
  }, [refreshSignal, reload]);

  useEffect(() => setGuesses(load("guesses", {})), []);

  // Drawn in advance so one tap can open the share sheet.
  const hasNotes = (inbox?.notes.length ?? 0) > 0;
  useEffect(() => {
    if (!hasNotes) return;
    cardBlob({ content: { kind: "got" }, theme: "classic", link: crushLink(linkHandle), example })
      .then(setCard)
      .catch(() => {});
  }, [hasNotes, linkHandle, example]);

  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(0), 1500);
    return () => clearTimeout(timer);
  }, [burst]);

  async function act(noteId: string, work: () => Promise<unknown>, done: string) {
    setBusy(noteId);
    try {
      await work();
      if (done) show(done);
      reload();
    } catch (found) {
      show(problem(found));
    }
    setBusy("");
  }

  async function invite() {
    document.getElementById("invite")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (example) return show("This is an example, so there's nothing to send. Make your own link to invite friends.");
    show(OUTCOME_MESSAGE[await shareText(`Make your own crush link and see who likes you 👀\n${inviteLink(linkHandle)}`)]);
  }

  if (!inbox || now === null) {
    return (
      <div className="panel text-center" role="status">
        <p className="text-mist">{error || "Opening your inbox…"}</p>
        {error && (
          <button type="button" className="btn-pink mt-3" onClick={reload}>
            Try again
          </button>
        )}
      </div>
    );
  }

  const { stats } = inbox;
  const guessing = isUnlocked("guess", now);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            [stats.admirers, stats.admirers === 1 ? "admirer" : "admirers"],
            [stats.notes, stats.notes === 1 ? "note" : "notes"],
            [stats.views ?? "?", stats.views === null ? "views drop at 8pm" : "link views"],
          ] as const
        ).map(([value, label]) => (
          <div key={label} className="rounded-2xl border border-line bg-panel px-1 py-3">
            <p className="font-display text-3xl text-pink">{value}</p>
            <p className="text-xs text-mist">{label}</p>
          </div>
        ))}
      </div>

      {error && <p role="alert" className="text-sm font-bold text-neon">{error}</p>}

      {inbox.paused && (
        <p className="rounded-2xl bg-violet px-4 py-3 text-sm font-bold">Your link is paused. Nobody can send new notes.</p>
      )}

      {inbox.notes.length === 0 ? (
        empty
      ) : (
        <>
          <InviteMeter inbox={inbox} example={example} onInvite={invite} />
          <ul className="space-y-5">
            {inbox.notes.map((note) => {
              const actions: NoteActions = {
                open: () =>
                  act(
                    note.id,
                    async () => {
                      await source.open(note.id);
                      if (isUnlocked("storm", Date.now())) setBurst(Date.now());
                    },
                    "Opened.",
                  ),
                invite,
                report: (reason, block) =>
                  act(note.id, () => source.report(note.id, reason, block), "Reported. The note is gone from your inbox."),
                block: () => act(note.id, () => source.block(note.id), "Blocked."),
                remove: () => act(note.id, () => source.remove(note.id), "Deleted."),
                share: card
                  ? async () => show(OUTCOME_MESSAGE[await shareImage(card, "aurora-crush.png", `Someone has a crush on me 👀 Send yours\n${crushLink(linkHandle)}`)])
                  : undefined,
                reply: isUnlocked("reply", now) ? () => setReplying(note.id) : undefined,
              };
              return (
                <li key={note.id} className="space-y-3">
                  <NoteCard
                    note={note}
                    now={now}
                    canOpen={stats.credits > 0}
                    busy={busy === note.id}
                    actions={actions}
                    guess={guesses[note.id]}
                    onGuess={
                      guessing
                        ? (value) => {
                            const next = { ...guesses, [note.id]: value };
                            setGuesses(next);
                            save("guesses", next);
                          }
                        : undefined
                    }
                  />
                  {replying === note.id && !note.locked && (
                    <ReplyBox note={note} link={crushLink(linkHandle)} example={example} onClose={() => setReplying("")} say={show} />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {inbox.activity.length > 0 && (
        <section aria-label="Latest activity">
          <h2 className="mb-2 text-lg font-extrabold">{example ? "Latest (example)" : "Latest"}</h2>
          <ul className="space-y-2">
            {inbox.activity.map((item, i) => (
              <li key={i} className="flex justify-between gap-3 rounded-2xl border border-line px-4 py-3 text-sm">
                <span>{activityLine(item)}</span>
                <span className="shrink-0 text-mist">{timeAgo(item.at, now)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {footer?.(inbox, reload)}
      {burst > 0 && <Burst key={burst} />}
      {toast}
    </div>
  );
}
