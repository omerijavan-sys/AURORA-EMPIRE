"use client";

import { useEffect, useState } from "react";
import { deviceNumber, reportToKenya, topKenya, type KenyaBoard, type KenyaRow } from "@/lib/kenya";
import type { Row } from "@/lib/stats";
import { SUPPORT } from "./sheets";
import { Button } from "./ui";

const BOARDS: [KenyaBoard, string][] = [
  ["dares", "Most dares"],
  ["bravest", "Bravest"],
  ["refused", "Refused most"],
];

export function Kenya({ mine, onToast }: { mine: Row[]; onToast: (text: string) => void }) {
  const [board, setBoard] = useState<KenyaBoard>("dares");
  const [rows, setRows] = useState<KenyaRow[] | null>(null);
  const [problem, setProblem] = useState("");
  const [name, setName] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    let gone = false;
    setRows(null);
    setProblem("");
    topKenya(board)
      .then((found) => !gone && setRows(found))
      .catch(() => !gone && setProblem("Could not reach the Kenya board. Check your connection and try again."));
    return () => {
      gone = true;
    };
  }, [board, round]);

  const row = mine.find((r) => r.name === name) ?? mine[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        {BOARDS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={board === id} onClick={() => setBoard(id)} className={`min-h-[46px] rounded-2xl border-2 px-1 font-display text-[11px] uppercase ${board === id ? "border-pink bg-pink" : "border-line bg-panel"}`}>
            {label}
          </button>
        ))}
      </div>
      {problem ? (
        <div className="py-6 text-center">
          <p className="mb-4 text-base font-bold text-mist">{problem}</p>
          <Button tone="violet" onClick={() => setRound((r) => r + 1)}>
            Try again
          </Button>
        </div>
      ) : rows === null ? (
        <p className="py-8 text-center text-lg font-bold text-mist">Loading...</p>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-lg font-bold text-mist">Nobody is on this board yet. Be the first.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((entry, i) => (
            <li key={i} className={`card flex items-center gap-3 px-3 py-2 ${i === 0 ? "!border-gold" : ""}`}>
              <span className="w-8 text-center font-display text-xl text-mist">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-display text-lg">{entry.name}</span>
              <span className="font-display text-2xl">{entry.score}</span>
              <a className="quiet" href={`mailto:${SUPPORT}?subject=${encodeURIComponent("Aurora Dare name report")}&body=${encodeURIComponent(`Please check this name on the Kenya board: ${entry.name}`)}`}>
                Report
              </a>
            </li>
          ))}
        </ol>
      )}
      {row && (
        <div className="card mt-2 flex flex-col gap-3 p-4">
          <p className="text-sm font-bold text-mist">Joining shows one name and its scores to everyone. Use a nickname, never your full name or number.</p>
          <select className="field" value={row.name} onChange={(e) => setName(e.target.value)} aria-label="Name to put on the board">
            {mine.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
          <Button
            tone="gold"
            onClick={async () => {
              try {
                await reportToKenya(row.name, row.tally, deviceNumber());
                onToast(`${row.name} is on the Kenya board.`);
                setRound((r) => r + 1);
              } catch {
                onToast("That did not go through. Try again in a minute.");
              }
            }}
          >
            Put this name on the board
          </Button>
        </div>
      )}
    </div>
  );
}
