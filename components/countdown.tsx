"use client";

import Link from "next/link";
import { countdown, nextDrop } from "@/lib/drops";
import { useNow } from "./hooks";

/** Tonight's drop and the time left until it. */
export function DropTeaser() {
  const now = useNow();
  if (now === null) return <div className="panel h-[132px]" />;
  const next = nextDrop(now);
  if (!next) {
    return (
      <div className="panel">
        <p className="font-display text-2xl">Season 2 is coming</p>
        <p className="mt-1 text-mist">All of Season 1 has dropped. Keep your link: the next season starts soon.</p>
      </div>
    );
  }
  const soon = next.at - now <= 86_400_000;
  return (
    <Link href="/drop" prefetch={false} className="panel block">
      <p className="text-lg font-bold">
        {soon ? "Tonight at 8pm" : "Next drop"}: {next.drop.title.replace(/^See/, "see")}
      </p>
      <p className="mt-1 font-display text-4xl tabular-nums text-neon" aria-label="Time until the drop">
        {countdown(next.at - now)}
      </p>
    </Link>
  );
}
