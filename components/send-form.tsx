"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, problem } from "@/lib/client/api";
import { cardBlob } from "@/lib/client/card";
import { deviceId, load, rememberRef, save } from "@/lib/client/storage";
import { crushLink, OUTCOME_MESSAGE, shareImage, siteOrigin } from "@/lib/client/share";
import { allClues, STARTERS } from "@/lib/content/hints";
import { isUnlocked } from "@/lib/drops";
import { moderate } from "@/lib/moderation";
import { TOWNS } from "@/lib/towns";
import { Heart, Seal } from "./art";
import { useSession, useToast } from "./hooks";

const SHOWN_CLUES = 6;

function Sent({ handle, onAgain }: { handle: string; onAgain: () => void }) {
  const session = useSession();
  const [card, setCard] = useState<Blob | null>(null);
  const { show, toast } = useToast();
  const mine = session?.handle;

  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (!mine) return;
    cardBlob({ content: { kind: "sent" }, theme: "classic", link: crushLink(mine) }).then(setCard).catch(() => {});
  }, [mine]);

  return (
    <div className="space-y-6 text-center">
      <div className="open-note mx-auto w-32 pt-4">
        <Seal className="beat h-32 w-32" />
      </div>
      <div>
        <h1 className="title">Sealed and sent</h1>
        <p className="mt-2 text-lg text-mist">It's in {handle}'s inbox, locked until they open it.</p>
      </div>
      <div className="panel space-y-3">
        <p className="font-display text-2xl">Who has a crush on you?</p>
        {mine ? (
          <>
            <p className="text-mist">Post your own link and find out.</p>
            <button
              type="button"
              className="btn-pink w-full"
              disabled={!card}
              onClick={async () =>
                card && show(OUTCOME_MESSAGE[await shareImage(card, "aurora-crush-sent.png", `I just sent a secret crush note 🤫\n${siteOrigin()}/c/${mine}`)])
              }
            >
              Share that I sent one
            </button>
            <Link href="/" prefetch={false} className="btn-ghost w-full">
              Go to my inbox
            </Link>
          </>
        ) : (
          <>
            <p className="text-mist">Make your own link. It takes about 10 seconds, and it helps {handle} open a note.</p>
            <Link href={`/?ref=${handle}`} prefetch={false} className="btn-pink w-full text-lg">
              Get my own crush link
            </Link>
          </>
        )}
      </div>
      <button type="button" className="btn-small" onClick={onAgain}>
        Write another note to {handle}
      </button>
      {toast}
    </div>
  );
}

export function SendForm({ handle, paused }: { handle: string; paused: boolean }) {
  const [text, setText] = useState("");
  const [clue, setClue] = useState("");
  const [town, setTown] = useState("");
  const [name, setName] = useState("");
  const [showLetter, setShowLetter] = useState(true);
  const [letter, setLetter] = useState("");
  const [website, setWebsite] = useState("");
  const [adult, setAdult] = useState(false);
  const [clues, setClues] = useState<string[]>(() => allClues(false));
  const [page, setPage] = useState(0);
  const [allShown, setAllShown] = useState(false);
  const [error, setError] = useState<{ message: string; support: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [mine, setMine] = useState(false);
  // The button waits until the page can answer it. Tapping earlier would reload and lose the note.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setAdult(load("adult", false) || (document.querySelector<HTMLInputElement>("#adult")?.checked ?? false));
    // Anything typed or chosen before the page finished loading is kept.
    const typed = (selector: string) => document.querySelector<HTMLInputElement>(selector)?.value ?? "";
    setText(typed("#note"));
    setName(typed("#name"));
    setTown(typed("#town"));
    setLetter(typed("#letter").replace(/[^A-Za-z]/g, ""));
    setReady(true);
    const session = load<{ handle: string } | null>("session", null);
    setMine(session?.handle.toLowerCase() === handle.toLowerCase());
    rememberRef(handle);
    setClues(allClues(isUnlocked("clues", Date.now())));
    api(`users/${handle}/view`, { body: { deviceId: deviceId() } }).catch(() => {});
  }, [handle]);

  // A different handful each visit, so the choice stays small on a phone.
  const offset = useMemo(() => (handle.length * 7) % 50, [handle]);
  const visible = allShown
    ? clues
    : Array.from({ length: SHOWN_CLUES }, (_, i) => clues[(offset + (page * SHOWN_CLUES + i) * 7) % clues.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const verdict = moderate(text);
    if (!verdict.ok) return setError({ message: verdict.message, support: verdict.code === "self_harm" });
    if (!adult) return setError({ message: "Tick the box to confirm you're 18 or older.", support: false });
    setBusy(true);
    setError(null);
    try {
      await api("notes", {
        body: { to: handle, text, clue: clue || null, town: town || null, name, showLetter, letter, website, adult, senderId: deviceId() },
      });
      save("adult", true);
      setSent(true);
    } catch (found) {
      setError({ message: problem(found), support: found instanceof ApiError && found.code === "self_harm" });
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Sent
        handle={handle}
        onAgain={() => {
          setText("");
          setSent(false);
        }}
      />
    );
  }

  if (mine || paused) {
    return (
      <div className="panel space-y-3 text-center">
        <h1 className="title">{mine ? "This is your link" : `${handle} is taking a break`}</h1>
        <p className="text-mist">
          {mine ? "Share it so other people can send you notes." : "They aren't taking new notes right now."}
        </p>
        <Link href="/" prefetch={false} className="btn-pink w-full">
          {mine ? "Share my link" : "Get my own crush link"}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={send} className="space-y-6" noValidate method="post">
      <div>
        <h1 className="title break-words">Send {handle} a secret note 👻</h1>
        <p className="mt-2 text-mist">No login. {handle} only learns what you choose to tell them.</p>
      </div>

      <div>
        <label htmlFor="note" className="sr-only">
          Your note
        </label>
        <div className="note p-2">
          <textarea
            id="note"
            className="min-h-[130px] w-full resize-y rounded-xl bg-transparent p-3 text-xl text-ink placeholder:text-ink/50"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            maxLength={280}
            placeholder="Say the thing you've been too shy to say…"
          />
          <p className="px-3 pb-1 text-right text-xs text-ink/70" aria-live="off">
            {text.length}/280
          </p>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label="Quick starters">
          {STARTERS.map((s) => (
            <button key={s} type="button" className="chip shrink-0 whitespace-nowrap" onClick={() => setText(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <fieldset className="panel space-y-5">
        <legend className="sr-only">Hints</legend>
        <div>
          <h2 className="font-display text-2xl">Leave up to 3 hints</h2>
          <p className="text-sm text-mist">
            {handle} sees these while your note is still sealed. All optional. Pick only true ones.
          </p>
        </div>
        <div>
          <p className="mb-2 font-extrabold">A clue</p>
          <div className="flex flex-wrap gap-2">
            {visible.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={clue === c}
                className={`chip py-2 text-left ${clue === c ? "chip-on" : ""}`}
                onClick={() => setClue(clue === c ? "" : c)}
              >
                {c}
              </button>
            ))}
          </div>
          {clue && !visible.includes(clue) && <p className="mt-2 text-sm text-neon">Chosen: {clue}</p>}
          <div className="mt-3 flex gap-2">
            {!allShown && (
              <button type="button" className="btn-small" onClick={() => setPage(page + 1)}>
                Other clues
              </button>
            )}
            <button type="button" className="btn-small" onClick={() => setAllShown(!allShown)}>
              {allShown ? "Show fewer" : `All ${clues.length} clues`}
            </button>
          </div>
        </div>
        <div>
          <label htmlFor="town" className="mb-2 block font-extrabold">
            Your town
          </label>
          <select id="town" className="field" value={town} onChange={(e) => setTown(e.target.value)}>
            <option value="">Keep it secret</option>
            {TOWNS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="name" className="mb-2 block font-extrabold">
            Your name
          </label>
          <input
            id="name"
            className="field"
            value={name}
            maxLength={24}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            placeholder="Leave empty to stay secret"
          />
          <p className="mt-2 text-sm text-mist">
            {name.trim()
              ? `${handle} sees this name if they open your note.`
              : "Left empty, nobody can reveal who you are in the app."}
          </p>
          {name.trim() ? (
            <label className="mt-2 flex min-h-[44px] items-center gap-3">
              <input type="checkbox" className="h-6 w-6 accent-pink" checked={showLetter} onChange={(e) => setShowLetter(e.target.checked)} />
              Show my first letter as a hint
            </label>
          ) : (
            <div className="mt-3">
              <label htmlFor="letter" className="mb-2 block text-sm font-bold">
                First letter of your name, as a hint
              </label>
              <input
                id="letter"
                className="field w-24 text-center uppercase"
                value={letter}
                maxLength={1}
                autoComplete="off"
                onChange={(e) => setLetter(e.target.value.replace(/[^A-Za-z]/g, ""))}
              />
            </div>
          )}
        </div>
      </fieldset>

      {/* Only bots fill this in. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="absolute left-[-9999px] h-px w-px"
      />

      <label className="flex min-h-[44px] items-center gap-3">
        <input id="adult" type="checkbox" className="h-6 w-6 shrink-0 accent-pink" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        I'm 18 or older, and my note is kind
      </label>

      {error && (
        <div role="alert" className="rounded-2xl bg-paper px-4 py-3 font-bold text-ink">
          <p>{error.message}</p>
          {error.support && (
            <Link href="/safety#help" className="mt-2 inline-block underline">
              See help numbers
            </Link>
          )}
        </div>
      )}

      <button type="submit" className="btn-pink w-full text-lg" disabled={busy || !ready}>
        <Heart className="h-5 w-5" />
        {busy ? "Sealing your note…" : "Send secretly"}
      </button>
      <p className="text-center text-sm text-mist">
        Abusive notes are blocked and reported senders can be barred. <Link href="/safety" className="underline">Rules and privacy</Link>
      </p>
    </form>
  );
}
