/** Lyrics for the project, saved with it and used by AI Generate for sung songs. Syllables a line and in total. */
import { useMemo } from "react";
import { useEd } from "./context";
import { useStore } from "../store";
import { syllables } from "../theory";

const MAX = 20000;

export default function LyricsPanel() {
  const { store } = useEd();
  const lyrics = useStore(store, (s) => s.lyrics);
  const lines = useMemo(() => lyrics.split("\n"), [lyrics]);
  const counts = useMemo(() => lines.map((l) => (/^\s*\[.*\]\s*$/.test(l) ? null : syllables(l))), [lines]);
  const total = counts.reduce<number>((a, b) => a + (b ?? 0), 0);
  return (
    <div className="flex h-full min-h-0 flex-col p-2">
      <div className="mb-1 flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
        <span>Write sections like [Verse], [Chorus], [Bridge]. AI Generate can sing these lyrics.</span>
        <span className="ml-auto">{total} syllables · {lyrics.length.toLocaleString()} / {MAX.toLocaleString()} characters</span>
      </div>
      <div className="flex min-h-0 flex-1 overflow-auto rounded-lg border border-white/10 bg-black/40">
        <div aria-hidden className="w-10 shrink-0 select-none border-r border-white/10 py-2 text-right font-mono text-[11px] leading-5 text-zinc-500">
          {counts.map((c, i) => <div key={i} className="pr-1.5">{c ?? ""}</div>)}
        </div>
        <textarea aria-label="Lyrics" value={lyrics} maxLength={MAX} spellCheck wrap="off"
          onChange={(e) => { const v = e.target.value; store.update((s) => ({ ...s, lyrics: v }), "lyrics"); }}
          placeholder={"[Verse]\nWrite your lyrics here…\n\n[Chorus]\n…"}
          className="min-h-full flex-1 resize-none bg-transparent px-2 py-2 font-mono text-[13px] leading-5 text-zinc-100 outline-none placeholder:text-zinc-600"
          style={{ height: `${Math.max(10, lines.length + 2) * 20}px` }} />
      </div>
    </div>
  );
}
