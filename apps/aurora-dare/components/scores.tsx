"use client";

import { useState } from "react";
import { kenyaOpen } from "@/lib/kenya";
import { homeUrl, shareText } from "@/lib/share";
import { BADGES, BOARDS, rank, tonight, type BoardKind, type Row } from "@/lib/stats";
import type { Store } from "@/lib/use-store";
import { Kenya } from "./kenya";
import { Badges } from "./result";
import { Avatar, Button, Screen, TopBar } from "./ui";

type Tab = "tonight" | "phone" | "kenya";

const TABS: [Tab, string][] = [
  ["tonight", "Tonight"],
  ["phone", "All time"],
  ["kenya", "Kenya"],
];

const CROWNS: { board: BoardKind; title: string; colour: string; empty: string }[] = [
  { board: "bravest", title: "Bravest", colour: "#00C853", empty: "Nobody yet" },
  { board: "coward", title: "Coward", colour: "#FF2D55", empty: "No cowards yet" },
  { board: "refused", title: "Refused most", colour: "#FFD700", empty: "No refusals yet" },
];

function summary(rows: Row[]): string {
  const parts = CROWNS.map(({ board, title }) => {
    const top = rank(rows, board)[0];
    return top ? `${title}: ${top.name}` : null;
  }).filter(Boolean);
  return `Tonight on Aurora Dare. ${parts.join(". ")}. Think you're braver?`;
}

export function Scores({ store, onBack, onToast, start = "tonight" }: { store: Store; onBack: () => void; onToast: (text: string) => void; start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start);
  const [board, setBoard] = useState<BoardKind>("bravest");
  const [sure, setSure] = useState(false);
  const { game, alltime } = store.saved;
  const rows = tonight(game.players, game.tallies);
  const ordered = [...rows].sort((a, b) => b.tally.points - a.tally.points || b.tally.passed - a.tally.passed);
  const ranked = rank(Object.values(alltime), board);
  const unit = BOARDS.find((b) => b.id === board)!.unit;

  return (
    <Screen>
      <TopBar title="Leaders" onBack={onBack} />
      <div className="mb-4 grid grid-cols-3 gap-2" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`tab-${id}`} className={`min-h-[48px] rounded-2xl border-2 font-display text-sm uppercase ${tab === id ? "border-gold bg-gold text-night" : "border-line bg-panel"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "tonight" && (
        <div className="flex flex-1 flex-col gap-4" data-testid="tonight">
          {rows.length === 0 ? (
            <p className="my-auto text-center text-xl font-bold text-mist">Add players and spin. The scores land here.</p>
          ) : (
            <>
              <div className="flex flex-col gap-3">
                {CROWNS.map(({ board: id, title, colour, empty }) => {
                  const top = rank(rows, id)[0];
                  return (
                    <div key={id} className="card flex items-center justify-between gap-3 px-4 py-3" style={{ borderColor: colour }}>
                      <span className="font-display text-base uppercase" style={{ color: colour }}>
                        {title}
                      </span>
                      <span className={`min-w-0 truncate text-right ${top ? "font-display text-2xl" : "text-base font-bold text-mist"}`}>{top ? top.name : empty}</span>
                    </div>
                  );
                })}
              </div>
              <ul className="flex flex-col gap-2">
                {ordered.map((row) => (
                  <li key={row.name} className="card px-3 py-2">
                    <div className="flex items-center gap-3">
                      <Avatar name={row.name} colour={row.colour} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-lg">{row.name}</span>
                        <span className="block text-sm font-bold text-mist">
                          {row.tally.passed} passed, {row.tally.failed} failed, {row.tally.refused} refused
                        </span>
                      </span>
                      <span className="font-display text-3xl text-gold">{row.tally.points}</span>
                    </div>
                    <div className="mt-1 empty:hidden">
                      <Badges tally={row.tally} />
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-col gap-4 pt-2">
                <Button
                  tone="violet"
                  onClick={async () => {
                    const result = await shareText("Aurora Dare", summary(rows), homeUrl());
                    if (result === "copied") onToast("Scores copied. Paste them in the group.");
                  }}
                >
                  Share tonight
                </Button>
                <Button
                  tone="dark"
                  onClick={() => {
                    if (!sure) return setSure(true);
                    store.act({ type: "newNight" });
                    setSure(false);
                    onToast("Scores wiped. New night.");
                  }}
                >
                  {sure ? "Tap again to wipe tonight" : "Start a new night"}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "phone" && (
        <div className="flex flex-col gap-4" data-testid="alltime">
          <div className="grid grid-cols-2 gap-2">
            {BOARDS.map((item) => (
              <button key={item.id} type="button" aria-pressed={board === item.id} onClick={() => setBoard(item.id)} className={`min-h-[46px] rounded-2xl border-2 font-display text-xs uppercase ${board === item.id ? "border-pink bg-pink" : "border-line bg-panel"}`}>
                {item.name}
              </button>
            ))}
          </div>
          {ranked.length === 0 ? (
            <p className="py-8 text-center text-lg font-bold text-mist">No names on this board yet.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {ranked.slice(0, 20).map((row, i) => (
                <li key={row.name} className={`card flex items-center gap-3 px-3 py-2 ${i === 0 ? "!border-gold" : ""}`}>
                  <span className="w-8 text-center font-display text-xl text-mist">{i + 1}</span>
                  <Avatar name={row.name} colour={row.colour} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-lg">{row.name}</span>
                    {i === 0 && board !== "coward" && board !== "refused" && <span className="block text-sm font-bold text-gold">Dare King or Queen</span>}
                  </span>
                  <span className="text-right">
                    <span className="block font-display text-2xl">{row.score}</span>
                    <span className="block text-xs font-bold text-mist">{unit}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <h2 className="mt-3 font-display text-lg uppercase">Badges</h2>
          <ul className="flex flex-col gap-2">
            {BADGES.map((badge) => (
              <li key={badge.id} className="flex items-center gap-3">
                <span className="w-40 shrink-0 rounded-full px-3 py-1 text-center font-display text-xs text-night" style={{ background: badge.colour === "#7C3AED" ? "#C4A5FF" : badge.colour }}>
                  {badge.name}
                </span>
                <span className="text-sm font-bold text-mist">{badge.how}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === "kenya" && kenyaOpen() && <Kenya mine={rank(Object.values(alltime), "bravest")} onToast={onToast} />}

      {tab === "kenya" && !kenyaOpen() && (
        <div className="my-auto flex flex-col gap-4 text-center" data-testid="kenya">
          <p className="font-display text-3xl uppercase leading-tight text-gold">The Kenya board is not open yet</p>
          <p className="text-lg font-bold text-mist">It opens when the game is connected to its online database. Until then every score stays on this phone, and no made-up players are shown.</p>
        </div>
      )}
    </Screen>
  );
}
