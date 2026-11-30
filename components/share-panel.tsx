"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cardBlob, type CardContent } from "@/lib/client/card";
import { copyText, crushLink, isLocalOnly, OUTCOME_MESSAGE, readable, shareImage, shareText } from "@/lib/client/share";
import { CAPTIONS } from "@/lib/content/captions";
import { useToast } from "./hooks";
import { PostOnPrimegram } from "./primegram";

export function LocalWarning() {
  const [local, setLocal] = useState(false);
  useEffect(() => setLocal(isLocalOnly()), []);
  if (!local) return null;
  return (
    <p className="rounded-2xl border-2 border-neon/60 p-3 text-sm text-white">
      This link only works on this computer. To test with phones, open the app using the Network address shown in the
      terminal. To let friends anywhere use it, put the site online (see DONE.md).
    </p>
  );
}

/** The link and the three ways to get it out into the world. */
export function SharePanel({ handle, content = { kind: "invite" } }: { handle: string; content?: CardContent }) {
  const [link, setLink] = useState("");
  const [card, setCard] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const { show, toast } = useToast();

  useEffect(() => setLink(crushLink(handle)), [handle]);

  // Draw the card ahead of the tap: phones only open the share sheet straight from a tap.
  const kind = JSON.stringify(content);
  useEffect(() => {
    if (!link) return;
    let current = true;
    const timer = setTimeout(() => {
      cardBlob({ content: JSON.parse(kind) as CardContent, theme: "classic", link })
        .then((blob) => current && setCard(blob))
        .catch(() => current && setCard(null));
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [link, kind]);

  useEffect(() => {
    if (!card) return;
    const url = URL.createObjectURL(card);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [card]);

  const message = `${CAPTIONS[0]}\n${link}`;

  return (
    <div className="space-y-3">
      <Link href="/cards" prefetch={false} className="flex items-center gap-4 rounded-2xl py-1">
        <span className="block aspect-[9/16] w-24 shrink-0 -rotate-3 overflow-hidden rounded-xl border-2 border-line bg-night shadow-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt="Preview of your card" width={1080} height={1920} className="h-full w-full" />}
        </span>
        <span className="text-sm text-mist">
          Friends scan this card or tap your link.
          <span className="mt-2 block font-bold text-neon underline underline-offset-4">Change the style or caption</span>
        </span>
      </Link>
      <p className="select-all break-all rounded-2xl border-2 border-dashed border-pink/70 bg-night px-4 py-3 text-center text-lg font-extrabold">
        {link ? readable(link) : "…"}
      </p>
      <button
        type="button"
        className="btn-pink w-full"
        disabled={!card}
        onClick={async () => card && show(OUTCOME_MESSAGE[await shareImage(card, "aurora-crush.png", message)])}
      >
        {card ? "Share my card to Status" : "Drawing your card…"}
      </button>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className="btn-ghost"
          onClick={async () => show((await copyText(link)) ? "Link copied." : OUTCOME_MESSAGE.failed)}
        >
          Copy link
        </button>
        <button type="button" className="btn-ghost" onClick={async () => show(OUTCOME_MESSAGE[await shareText(message)])}>
          Share link
        </button>
      </div>
      <PostOnPrimegram blob={card} filename="aurora-crush.png" caption={() => message} />
      <LocalWarning />
      {toast}
    </div>
  );
}
