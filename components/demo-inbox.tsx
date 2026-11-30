"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { demo } from "@/lib/client/demo";
import { HeartMeter } from "./art";
import { InboxView, type InboxSource } from "./inbox-view";

export function DemoInbox() {
  const [signal, setSignal] = useState(0);
  const source = useMemo<InboxSource>(
    () => ({
      load: demo.load,
      open: demo.open,
      report: (noteId) => demo.remove(noteId),
      block: demo.remove,
      remove: demo.remove,
    }),
    [],
  );
  const change = (work: () => unknown) => {
    work();
    setSignal((n) => n + 1);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border-2 border-neon p-4">
        <p className="font-extrabold text-neon">Example inbox. Nobody sent these notes.</p>
        <p className="text-sm text-mist">Play with it to see how yours will work. Nothing leaves this phone.</p>
        <div className="mt-3 grid gap-2 min-[360px]:grid-cols-2">
          <button type="button" className="btn bg-neon text-night" onClick={() => change(demo.addFriend)}>
            Add a pretend friend
          </button>
          <button type="button" className="btn-ghost" onClick={() => change(demo.reset)}>
            Start over
          </button>
        </div>
      </div>

      <section aria-label="Example crush meter">
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-[96px] leading-none text-pink">12</p>
          <HeartMeter level={87} />
        </div>
        <p className="font-display text-3xl">secret admirers 🔥</p>
        <p className="mt-2 text-xl font-extrabold">Crush level: 87%, Main Character</p>
        <p className="text-sm text-mist">Example numbers.</p>
      </section>

      <InboxView source={source} linkHandle="yourname" example refreshSignal={signal} />

      <Link href="/" prefetch={false} className="btn-pink w-full text-lg">
        Get my real crush link
      </Link>
    </div>
  );
}
