"use client";

import Link from "next/link";
import { countdown, DROPS, dropTime, nextDrop } from "@/lib/drops";
import { useNow } from "./hooks";

const day = (at: number) =>
  new Date(at).toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "short", timeZone: "Africa/Nairobi" });

export function DropBoard() {
  const now = useNow();
  if (now === null) return <div className="panel h-48" />;
  const next = nextDrop(now);
  const open = DROPS.map((drop, index) => ({ drop, index })).filter(({ index }) => now >= dropTime(index)).reverse();

  return (
    <div className="space-y-5">
      <section className="panel space-y-2 text-center">
        {next ? (
          <>
            <p className="text-lg font-bold">Next drop: {day(next.at)} at 8pm</p>
            <p className="font-display text-5xl tabular-nums text-neon">{countdown(next.at - now)}</p>
            <h2 className="font-display text-2xl">{next.drop.title}</h2>
            <p className="text-mist">{next.drop.detail}</p>
          </>
        ) : (
          <>
            <h2 className="font-display text-3xl">Season 2 is coming</h2>
            <p className="text-mist">Every Season 1 drop is open. Keep your link for what's next.</p>
          </>
        )}
      </section>

      {open.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-2xl">Already dropped</h2>
          <ul className="space-y-3">
            {open.map(({ drop, index }) => (
              <li key={drop.id} className="note">
                <p className="text-sm text-ink/70">{day(dropTime(index))}</p>
                <h3 className="text-lg font-extrabold">{drop.title}</h3>
                <p className="text-ink/80">{drop.detail}</p>
                <Link href={drop.href} prefetch={false} className="btn-violet mt-3 w-full">
                  Try it
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {next && next.index + 1 < DROPS.length && (
        <section>
          <h2 className="mb-3 font-display text-2xl">Still sealed</h2>
          <ul className="space-y-2">
            {DROPS.map((drop, index) =>
              index > next.index ? (
                <li key={drop.id} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-line px-4 py-3">
                  <span aria-hidden="true">🔒</span>
                  <span className="flex-1 text-mist">Drop {index + 1}</span>
                  <span className="text-sm font-bold">{day(dropTime(index))}</span>
                </li>
              ) : null,
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
