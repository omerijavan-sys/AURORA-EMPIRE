"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { countdown, didDrop, dropAt, liveRun, reminderFile } from "@/lib/drop";
import { checkName, NAME_LIMIT } from "@/lib/filter";
import { download, homeUrl, shareText, whatsappLink } from "@/lib/share";
import { sounds } from "@/lib/sound";
import type { Store } from "@/lib/use-store";
import { confetti, shake } from "./fx";
import { useNow } from "./home";
import { Button, Screen, TopBar } from "./ui";

const DareCam = dynamic(() => import("./dare-cam").then((m) => m.DareCam), { ssr: false });

export function Daily({ store, onBack, onToast }: { store: Store; onBack: () => void; onToast: (text: string) => void }) {
  const now = useNow(500);
  const [filming, setFilming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const seenDay = useRef<number | null>(null);
  const drop = now === null ? null : dropAt(now);
  const { streak, myName } = store.saved;

  useEffect(() => {
    if (store.ready) setName((n) => n || store.saved.myName);
  }, [store.ready, store.saved.myName]);

  // Watching the clock strike seven is part of the fun.
  const day = drop?.day;
  useEffect(() => {
    if (day === undefined) return;
    if (seenDay.current !== null && seenDay.current !== day) {
      sounds.fanfare();
      shake();
      confetti(200);
      setFilming(null);
    }
    seenDay.current = day;
  }, [day]);

  if (now === null || !drop) {
    return (
      <Screen>
        <TopBar title="Today's dare" onBack={onBack} />
      </Screen>
    );
  }
  const left = countdown(drop.endsAt - now);
  const done = streak.last === drop.day;
  const run = liveRun(streak, drop.day);
  const link = `${homeUrl()}?go=daily`;
  const words = `TODAY ONLY on Aurora Dare: ${drop.text}`;

  function finish() {
    if (done) return;
    store.update((s) => ({ streak: didDrop(s.streak, dropAt(Date.now()).day) }));
    sounds.fanfare();
    sounds.cheer();
    confetti(220);
    shake();
  }

  return (
    <Screen className="gap-5">
      <TopBar title="Today's dare" onBack={onBack} />
      <div className="text-center" role="timer" aria-label={`${left.hours} hours ${left.minutes} minutes left`}>
        <p className="font-display text-[clamp(3rem,16vw,4.6rem)] tabular-nums leading-none text-pink" data-testid="countdown">
          {left.hours}:{left.minutes}:{left.seconds}
        </p>
        <p className="mt-1 text-base font-bold text-mist">left, then it&apos;s gone for good</p>
      </div>
      <article className="pop card !border-gold px-5 py-6" style={{ boxShadow: "8px 8px 0 0 #FFD700" }} key={drop.day}>
        <p className="mb-3 font-display text-xl uppercase text-gold">Today only</p>
        <p className="text-3xl font-extrabold leading-snug" data-testid="drop-text">
          {drop.text}
        </p>
      </article>

      <div className="grid grid-cols-3 gap-3 text-center">
        {[
          [run, "day streak"],
          [streak.best, "best streak"],
          [streak.total, "drops done"],
        ].map(([value, label]) => (
          <div key={label} className="card py-2">
            <p className="font-display text-3xl text-gold">{value}</p>
            <p className="text-xs font-bold text-mist">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-4">
        {done ? (
          <p className="pop text-center font-display text-2xl uppercase text-green" data-testid="drop-done">
            Done. Come back at 7pm.
          </p>
        ) : (
          <>
            <label className="flex items-center gap-3">
              <span className="shrink-0 text-sm font-bold text-mist">Name on your video</span>
              <input className="field !min-h-[46px] !text-base" value={name} maxLength={NAME_LIMIT} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            </label>
            <Button
              className="beat !min-h-[72px] !bg-[#ff0f2f] text-2xl"
              onClick={() => {
                const checked = checkName(name || "Me");
                if (!checked.ok) return onToast(checked.why);
                if (name) store.update(() => ({ myName: checked.name }));
                setFilming(checked.name);
              }}
              data-testid="drop-record"
            >
              <span className="h-5 w-5 rounded-full border-4 border-white" aria-hidden />
              Record proof
            </Button>
            <Button tone="green" quiet onClick={finish} data-testid="drop-did">
              I did it
            </Button>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button
            tone="violet"
            className="!text-base"
            onClick={async () => {
              if ((await shareText("Aurora Dare", words, link)) === "copied") onToast("Copied. Paste it in the group.");
            }}
          >
            Challenge a friend
          </Button>
          <a className="btn btn-dark !text-base" href={whatsappLink(`${words} ${link}`)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        </div>
        <button
          type="button"
          className="quiet self-center"
          data-testid="remind"
          onClick={() => {
            download(new Blob([reminderFile(link, Date.now())], { type: "text/calendar" }), "aurora-dare-7pm.ics");
            onToast("Open the downloaded file to add a 7pm reminder to your calendar.");
          }}
        >
          Remind me every day at 7pm
        </button>
      </div>

      {filming && <DareCam name={filming} colour="#FFD700" text={`TODAY ONLY: ${drop.text}`} onRecorded={finish} onClose={() => setFilming(null)} />}
    </Screen>
  );
}
