// Stickers (big emoji) and GIF search, opened from the message box.
import { useEffect, useState } from "react";
import { backend } from "../lib/backend";
import type { SendInput } from "../lib/types";
import { Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

const STICKERS = ["😂", "🥹", "😍", "😎", "🤩", "😭", "😡", "🥳", "🤯", "🫶🏾", "🙌🏾", "💪🏾", "🔥", "💯", "🎉", "❤️", "🇰🇪", "🦁", "🚀", "👑"];

export function Picker({ open, onClose, onSend, toast }: { open: boolean; onClose(): void; onSend(m: SendInput): void; toast(s: string): void }) {
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<{ id: string; url: string; preview: string }[] | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(() => {
      setProblem("");
      backend.gifs(q).then((g) => live && setGifs(g)).catch((e: Error) => { if (live) { setGifs([]); setProblem(e.message); } });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [open, q]);
  const sendGif = async (url: string) => {
    onClose();
    try {
      const file = await (await fetch(url)).blob();
      onSend({ kind: "image", file, meta: { name: "gif.gif", size: file.size, mime: "image/gif" } });
    } catch {
      toast(t("Couldn't load GIFs"));
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("Stickers and GIFs")}>
      <div className="grid grid-cols-5 gap-1">
        {STICKERS.map((s) => (
          <button key={s} onClick={() => { onClose(); onSend({ kind: "text", body: s, meta: { sticker: true } }); }} className="grid h-14 place-items-center rounded-2xl text-4xl hover:bg-white/10">{s}</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search GIFs")} aria-label={t("Search GIFs")} className="glass-soft mt-3 h-11 w-full rounded-2xl bg-transparent px-4" />
      {problem && <p className="mt-2 text-center text-sm text-white/55">{problem}</p>}
      {gifs === null ? (
        <div className="mt-4 grid place-items-center"><Spinner /></div>
      ) : (
        <div className="mt-2 grid grid-cols-3 gap-1">
          {gifs.map((g) => (
            <button key={g.id} onClick={() => void sendGif(g.url)} aria-label="GIF"><img src={g.preview} alt="" loading="lazy" className="h-24 w-full rounded-xl object-cover" /></button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
