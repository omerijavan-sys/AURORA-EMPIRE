"use client";

import { useState } from "react";
import { timeAgo } from "@/lib/stats";
import type { InboxNote } from "@/lib/types";
import { Seal, Smudges } from "./art";

export const REPORT_CHOICES = [
  ["bullying", "Bullying or insult"],
  ["sexual", "Sexual content"],
  ["threat", "Threat"],
  ["hate", "Hate"],
  ["personal_info", "Shares private information"],
  ["other", "Something else"],
] as const;

export interface NoteActions {
  open: () => void;
  invite: () => void;
  report: (reason: string, block: boolean) => void;
  block: () => void;
  remove: () => void;
  share?: () => void;
  reply?: () => void;
}

function Hint({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="w-14 shrink-0 text-sm text-ink/70">{label}</dt>
      <dd className={value ? "font-extrabold" : "text-sm text-ink/60"}>{value ?? "Kept secret"}</dd>
    </div>
  );
}

/** Report, block and delete are on every note, sealed or open. */
function Menu({ actions }: { actions: NoteActions }) {
  const [view, setView] = useState<"closed" | "menu" | "report" | "block" | "delete">("closed");
  const [reason, setReason] = useState<string>("bullying");
  const [block, setBlock] = useState(true);
  const button = "min-h-[44px] rounded-xl border-2 border-ink/25 px-3 text-sm font-bold";

  if (view === "closed") {
    return (
      <div className="flex justify-end">
        <button type="button" className="min-h-[44px] px-2 text-sm font-bold underline underline-offset-4" onClick={() => setView("menu")}>
          Report or block
        </button>
      </div>
    );
  }
  return (
    <div className="mt-2 space-y-3 border-t-2 border-ink/10 pt-3">
      {view === "menu" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setView("report")}>
            Report
          </button>
          <button type="button" className={button} onClick={() => setView("block")}>
            Block sender
          </button>
          <button type="button" className={button} onClick={() => setView("delete")}>
            Delete
          </button>
          <button type="button" className={button} onClick={() => setView("closed")}>
            Cancel
          </button>
        </div>
      )}
      {view === "report" && (
        <>
          <label className="block text-sm font-bold">
            What's wrong with it?
            <select
              className="mt-1 block min-h-[44px] w-full rounded-xl border-2 border-ink/25 bg-white px-3"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REPORT_CHOICES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-[44px] items-center gap-3 text-sm font-bold">
            <input type="checkbox" className="h-6 w-6 accent-violet" checked={block} onChange={(e) => setBlock(e.target.checked)} />
            Also block this sender
          </label>
          <div className="flex gap-2">
            <button type="button" className={`${button} bg-ink text-white`} onClick={() => actions.report(reason, block)}>
              Send report
            </button>
            <button type="button" className={button} onClick={() => setView("closed")}>
              Cancel
            </button>
          </div>
        </>
      )}
      {(view === "block" || view === "delete") && (
        <>
          <p className="text-sm font-bold">
            {view === "block"
              ? "Block this sender? Their notes disappear and they can't reach you from that phone."
              : "Delete this note for good?"}
          </p>
          <div className="flex gap-2">
            <button type="button" className={`${button} bg-ink text-white`} onClick={view === "block" ? actions.block : actions.remove}>
              {view === "block" ? "Block" : "Delete"}
            </button>
            <button type="button" className={button} onClick={() => setView("closed")}>
              Keep it
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function NoteCard({
  note,
  now,
  canOpen,
  busy,
  actions,
  guess,
  onGuess,
}: {
  note: InboxNote;
  now: number;
  canOpen: boolean;
  busy: boolean;
  actions: NoteActions;
  /** Only present once the guess board has dropped. */
  guess?: string;
  onGuess?: (value: string) => void;
}) {
  const hasHints = note.hints.letter || note.hints.town || note.hints.clue;
  return (
    <article className={`note space-y-4 ${note.locked ? "" : "open-note"}`} aria-label={note.locked ? "Sealed note" : "Opened note"}>
      <p className="text-sm font-bold text-ink/70">
        {note.locked ? "Sealed note" : "Opened note"}, {timeAgo(note.createdAt, now)}
      </p>

      {note.locked ? (
        <div className="relative py-2">
          <Smudges lines={note.lines} />
          <Seal className="absolute -top-8 right-0 h-16 w-16 rotate-12" />
        </div>
      ) : (
        <>
          <p className="whitespace-pre-wrap break-words text-2xl font-semibold leading-snug">{note.text}</p>
          <p className="font-display text-xl text-violet">{note.name ? `From ${note.name}` : "They stayed secret"}</p>
        </>
      )}

      {hasHints ? (
        <dl className="space-y-1 rounded-xl border-2 border-dashed border-violet/60 p-3">
          <Hint label="Letter" value={note.hints.letter ? `Starts with “${note.hints.letter}”` : null} />
          <Hint label="Town" value={note.hints.town} />
          <Hint label="Clue" value={note.hints.clue} />
        </dl>
      ) : (
        <p className="text-sm text-ink/70">No hints. This one wants to stay a mystery.</p>
      )}

      {note.locked && (
        <p className="text-sm font-bold">{note.hasName ? "Their name is inside." : "No name inside, only the words."}</p>
      )}

      {onGuess && (
        <label className="block text-sm font-bold">
          My guess
          <input
            className="mt-1 block min-h-[44px] w-full rounded-xl border-2 border-ink/25 bg-white px-3 text-base"
            value={guess ?? ""}
            maxLength={30}
            onChange={(e) => onGuess(e.target.value)}
            placeholder="Only your phone sees this"
          />
        </label>
      )}

      <div className="grid gap-2">
        {note.locked &&
          (canOpen ? (
            <button type="button" className="btn-pink w-full" disabled={busy} onClick={actions.open}>
              {busy ? "Opening…" : "Open this note"}
            </button>
          ) : (
            <button type="button" className="btn w-full bg-ink text-white" onClick={actions.invite}>
              Invite friends to open it
            </button>
          ))}
        {actions.share && (
          <button type="button" className="btn-violet w-full" onClick={actions.share}>
            Share to Status
          </button>
        )}
        {actions.reply && !note.locked && (
          <button type="button" className="btn w-full border-2 border-ink/25" onClick={actions.reply}>
            Reply on my Status
          </button>
        )}
      </div>
      <Menu actions={actions} />
    </article>
  );
}
