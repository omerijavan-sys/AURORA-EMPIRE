"use client";

/** Primegram X: the card at the foot of every page, and the way to post a card there. */
import { useEffect, useState } from "react";
import { copyText, download } from "@/lib/client/share";

const PRIMEGRAM = "https://primegramx.co.ke/";

export function PrimegramCard() {
  return (
    <a href={PRIMEGRAM} target="_blank" rel="noopener" className="panel mt-10 flex items-center gap-3 !p-3.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/primegram.webp" alt="" width={44} height={44} className="h-11 w-11 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold text-white">Get Primegram X</span>
        <span className="block text-sm text-mist">Posts, Reels, messages and music in one app</span>
      </span>
      <span className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-extrabold text-night">Get</span>
    </a>
  );
}

/** A new Primegram X post with the words already written. */
const primegramPost = (text: string) => `${PRIMEGRAM}create?text=${encodeURIComponent(Array.from(text).slice(0, 1000).join(""))}`;

/** Saves the card, then opens a new Primegram X post with the caption written, ready for the card to be picked. */
/** `caption` is asked for only on a tap, because building a link needs the browser. */
export function PostOnPrimegram({ blob, filename, caption }: { blob: Blob | null; filename: string; caption: () => string }) {
  const [written, setWritten] = useState("");
  useEffect(() => setWritten(""), [blob]);

  return (
    <div className="space-y-3">
      <button
        type="button"
        className="btn-ghost w-full"
        disabled={!blob}
        onClick={async () => {
          if (!blob) return;
          const words = caption();
          copyText(words); // a spare copy, started inside the tap so the browser allows it
          download(blob, filename);
          setWritten(words);
        }}
      >
        Post on Primegram
      </button>
      {written && (
        <p role="status" className="rounded-2xl border-2 border-line bg-night p-3 text-center text-sm">
          Card saved. Your caption is already written in Primegram X: just pick the card.{" "}
          <a href={primegramPost(written)} target="_blank" rel="noopener" className="inline-block py-1 font-extrabold text-neon underline underline-offset-4">
            Open Primegram X
          </a>
        </p>
      )}
    </div>
  );
}
