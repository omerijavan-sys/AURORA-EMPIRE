"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { forget } from "@/lib/client/storage";
import { timeAgo } from "@/lib/stats";
import type { Activity, Inbox, Pulse } from "@/lib/types";
import { HeartMeter } from "./art";
import { DropTeaser } from "./countdown";
import { useNow, usePoll, useSession } from "./hooks";
import { SharePanel } from "./share-panel";

export function activityLine(item: Activity): string {
  if (item.kind === "invite") return "A friend joined using your link";
  return item.town ? `Someone from ${item.town} sent you a note` : "Someone sent you a note";
}

/** Real activity from the last day across the whole app. Says nothing when there is none. */
function LivePulse() {
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const now = useNow(30_000);
  usePoll(() => void api<Pulse>("pulse").then(setPulse).catch(() => {}), 30_000);
  if (!pulse?.lastNoteAt || now === null) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-mist">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-neon" aria-hidden="true" />
      {pulse.lastTown ? `A note was sent from ${pulse.lastTown}` : "A secret note was sent"} {timeAgo(pulse.lastNoteAt, now)}.{" "}
      {pulse.notesToday} today.
    </p>
  );
}

function Dashboard({ handle, secret }: { handle: string; secret: string }) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [lost, setLost] = useState(false);
  const [offline, setOffline] = useState(false);
  const now = useNow(30_000);

  const refresh = useCallback(() => {
    api<Inbox>("inbox", { key: secret })
      .then((data) => {
        setInbox(data);
        setOffline(false);
      })
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) setLost(true);
        else setOffline(true);
      });
  }, [secret]);
  usePoll(refresh, 15_000);

  if (lost) {
    return (
      <div className="panel space-y-3">
        <p className="font-display text-2xl">This link is gone</p>
        <p className="text-mist">The server no longer knows the inbox saved on this phone. Make a new link to carry on.</p>
        <button type="button" className="btn-pink w-full" onClick={() => forget("session")}>
          Make a new link
        </button>
      </div>
    );
  }

  const stats = inbox?.stats;
  // Until the first note arrives, sharing comes first: a big zero helps nobody.
  const waiting = !stats?.notes;
  const meter = (
    <section aria-label="Crush meter" className="space-y-1">
      {!waiting && (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-[112px] leading-none text-pink">{stats.admirers}</p>
            <HeartMeter level={stats.level} />
          </div>
          <p className="font-display text-3xl">secret {stats.admirers === 1 ? "admirer" : "admirers"} 🔥</p>
        </>
      )}
      <p className="pt-2 text-xl font-extrabold">
        Crush level: {stats?.level ?? 0}%, {stats?.title ?? "Quiet season"}
      </p>
      <p className="text-sm text-mist">Just for fun. It counts the people who wrote to you, friends who joined and link views.</p>
    </section>
  );

  return (
    <div className="space-y-5">
      {waiting ? (
        <h1 className="font-display text-4xl leading-tight">Hey {handle}, post your link</h1>
      ) : (
        <p className="-mb-3 text-lg font-bold text-mist">Hey {handle}, you have</p>
      )}
      {!waiting && meter}

      {offline && <p role="alert" className="text-sm font-bold text-neon">Can't reach the server. Trying again.</p>}

      {!waiting && (
        <Link href="/inbox" prefetch={false} className="btn-violet w-full text-lg">
          Open my inbox ({stats.notes} {stats.notes === 1 ? "note" : "notes"})
        </Link>
      )}

      <section className="panel space-y-3">
        <h2 className="font-display text-2xl">{waiting ? "Your first note starts here" : "Get more notes"}</h2>
        <SharePanel handle={handle} />
      </section>

      {waiting && meter}

      {inbox && inbox.activity.length > 0 && now !== null && (
        <section aria-label="Latest activity">
          <h2 className="mb-2 text-lg font-extrabold">Latest</h2>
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
      <DropTeaser />
    </div>
  );
}

/** Visitors get the page the server drew; a returning owner gets their meter. */
export function Home({ visitor }: { visitor: React.ReactNode }) {
  const session = useSession();
  if (session) return <Dashboard handle={session.handle} secret={session.key} />;
  return (
    <>
      {visitor}
      <div className="mt-6 space-y-4">
        <LivePulse />
        <DropTeaser />
      </div>
    </>
  );
}
