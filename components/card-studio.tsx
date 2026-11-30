"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, problem } from "@/lib/client/api";
import { cardBlob, THEMES, type CardContent, type Theme } from "@/lib/client/card";
import { copyText, crushLink, download, OUTCOME_MESSAGE, shareImage } from "@/lib/client/share";
import { CAPTIONS, SHENG_PACK } from "@/lib/content/captions";
import { isUnlocked } from "@/lib/drops";
import type { Inbox } from "@/lib/types";
import { useNow, useSession, useToast } from "./hooks";
import { PostOnPrimegram } from "./primegram";
import { LocalWarning } from "./share-panel";

type Kind = "invite" | "got" | "count" | "sent" | "report";

export function CardStudio() {
  const session = useSession();
  const now = useNow(30_000);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [kind, setKind] = useState<Kind>("invite");
  const [theme, setTheme] = useState<Theme>("classic");
  const [caption, setCaption] = useState(0);
  const [card, setCard] = useState<{ blob: Blob; url: string; of: string } | null>(null);
  const [error, setError] = useState("");
  const { show, toast } = useToast();

  const secret = session?.key;
  useEffect(() => {
    if (secret) api<Inbox>("inbox", { key: secret }).then(setInbox).catch(() => {});
  }, [secret]);

  const handle = session?.handle ?? "yourname";
  const notes = inbox?.stats.notes ?? 0;
  const captions = useMemo(() => (now !== null && isUnlocked("captions", now) ? [...SHENG_PACK, ...CAPTIONS] : CAPTIONS), [now]);
  const chosenCaption = captions[caption % captions.length];

  // Cards that claim something are only offered once it is true.
  const kinds: ReadonlyArray<{ id: Kind; name: string; ready: boolean; why: string }> = [
    { id: "invite", name: "Send me a confession", ready: true, why: "" },
    { id: "got", name: "Someone has a crush on me", ready: notes > 0, why: "Unlocks with your first note." },
    { id: "count", name: "My admirer count", ready: notes > 0, why: "Unlocks with your first note." },
    { id: "sent", name: "I sent one", ready: true, why: "" },
    { id: "report", name: "Crush report", ready: !!inbox && now !== null && isUnlocked("report", now), why: "Arrives in a daily drop." },
  ];

  const content = useMemo<CardContent>(() => {
    if (kind === "count") return { kind, admirers: inbox?.stats.admirers ?? 0 };
    if (kind === "report") {
      const s = inbox?.stats;
      return {
        kind,
        rows: [
          ["Secret admirers", String(s?.admirers ?? 0)],
          ["Notes", String(s?.notes ?? 0)],
          ["Friends joined", String(s?.invites ?? 0)],
          ["Link views", String(s?.views ?? 0)],
          ["Crush level", `${s?.level ?? 0}%`],
        ],
      };
    }
    return { kind };
  }, [kind, inbox]);

  const ready = session !== undefined;
  const contentKey = JSON.stringify(content);
  // Describes the card being asked for. Drawing takes a moment, so the old one must not be shared meanwhile.
  const wanted = `${contentKey}|${theme}|${handle}`;
  const fresh = card?.of === wanted;
  useEffect(() => {
    if (!ready) return;
    let current = true;
    cardBlob({ content: JSON.parse(contentKey) as CardContent, theme, link: crushLink(handle), example: !session })
      .then((blob) => {
        if (!current) return;
        setCard({ blob, url: URL.createObjectURL(blob), of: wanted });
        setError("");
      })
      .catch((found) => current && setError(problem(found)));
    return () => {
      current = false;
    };
  }, [ready, wanted, contentKey, theme, handle, session]);

  // A picture's address is released only once another has replaced it.
  useEffect(() => {
    if (!card) return;
    return () => URL.revokeObjectURL(card.url);
  }, [card]);

  const message = () => `${chosenCaption}\n${crushLink(handle)}`;
  const filename = `aurora-crush-${kind}.png`;

  return (
    <div className="space-y-5">
      {session === null && (
        <div className="panel space-y-3">
          <p>This is a preview. Make your link and the card carries your own QR code.</p>
          <Link href="/" prefetch={false} className="btn-pink w-full">
            Get my crush link
          </Link>
        </div>
      )}

      <div className="relative mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-3xl border border-line bg-panel">
        {card ? (
          // A real image, so it can be pressed and held to save in apps that block downloads.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.url} alt={`Status card: ${kinds.find((k) => k.id === kind)?.name}`} width={1080} height={1920} className="h-full w-full" />
        ) : (
          <p className="flex h-full items-center justify-center px-4 text-center text-mist">{error || "Drawing your card…"}</p>
        )}
        {card && !fresh && (
          <p role="status" className="absolute inset-0 flex items-center justify-center bg-night/80 px-4 text-center font-bold">
            {error || "Drawing your card…"}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className="btn-pink col-span-2"
          disabled={!fresh || !session}
          onClick={async () => card && show(OUTCOME_MESSAGE[await shareImage(card.blob, filename, message())])}
        >
          Share to Status
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={!fresh}
          onClick={() => {
            if (!card) return;
            download(card.blob, filename);
            show(OUTCOME_MESSAGE.downloaded);
          }}
        >
          Download PNG
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={!session}
          onClick={async () => show((await copyText(crushLink(handle))) ? "Link copied." : OUTCOME_MESSAGE.failed)}
        >
          Copy link
        </button>
      </div>
      <PostOnPrimegram blob={fresh && session && card ? card.blob : null} filename={filename} caption={message} />
      <LocalWarning />

      <section>
        <h2 className="mb-2 font-display text-2xl">What it says</h2>
        <div className="flex flex-wrap gap-2">
          {kinds.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              className={`chip ${kind === k.id ? "chip-on" : ""} ${k.ready ? "" : "border-dashed"}`}
              onClick={() => (k.ready ? setKind(k.id) : show(k.why))}
            >
              {k.name}
              {k.ready ? "" : " 🔒"}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-display text-2xl">Style</h2>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => {
            const open = t.drop === null || (now !== null && isUnlocked(t.drop, now));
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={theme === t.id}
                className={`chip ${theme === t.id ? "chip-on" : ""} ${open ? "" : "border-dashed"}`}
                onClick={() => (open ? setTheme(t.id) : show("This style arrives in a daily drop."))}
              >
                {t.name}
                {open ? "" : " 🔒"}
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel space-y-3">
        <h2 className="font-display text-2xl">Caption</h2>
        <p className="text-xl font-semibold">{chosenCaption}</p>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn-ghost" onClick={() => setCaption((c) => c + 1)}>
            Another one
          </button>
          <button
            type="button"
            className="btn-violet"
            disabled={!session}
            onClick={async () => show((await copyText(message())) ? "Caption and link copied." : OUTCOME_MESSAGE.failed)}
          >
            Copy caption
          </button>
        </div>
      </section>
      {toast}
    </div>
  );
}
