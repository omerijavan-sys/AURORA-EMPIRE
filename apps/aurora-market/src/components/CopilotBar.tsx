import { motion } from "framer-motion";
import { Camera, Loader2, Mic, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { cls } from "../lib/util";

/** Floating AI glass search: type, speak, or snap a photo. */
export function CopilotBar({ onAsk, onSnap, busy, big }: { onAsk: (q: string) => void; onSnap: (f: File) => void; busy?: boolean; big?: boolean }) {
  const [q, setQ] = useState(""); const [listening, setListening] = useState(false); const file = useRef<HTMLInputElement>(null);
  const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const speak = () => {
    if (!SR) return; const r = new SR(); r.lang = "en-KE"; r.interimResults = true; setListening(true);
    r.onresult = (e: any) => { const t = Array.from(e.results).map((x: any) => x[0].transcript).join(" "); setQ(t); if (e.results[e.results.length - 1].isFinal) { setListening(false); onAsk(t); } };
    r.onerror = r.onend = () => setListening(false); r.start();
  };
  return (
    <motion.form layout onSubmit={(e) => { e.preventDefault(); if (q.trim()) onAsk(q.trim()); }}
      className={cls("glass flex items-center gap-2 rounded-full pl-4 pr-1.5", big ? "h-16" : "h-14", (busy || listening) && "led")}>
      {busy ? <Loader2 size={20} className="shrink-0 animate-spin text-amber-300" /> : <Sparkles size={20} className="shrink-0 text-amber-300" />}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={listening ? "Listening…" : "Ask the AI copilot: clean white sneakers under 4,500, same-day…"}
        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-white/40" aria-label="Search with AI" enterKeyHint="search" />
      {SR && <button type="button" onClick={speak} aria-label="Speak" className={cls("grid h-11 w-11 shrink-0 place-items-center rounded-full transition", listening ? "bg-crimson text-white" : "bg-white/10 hover:bg-white/15")}><Mic size={18} /></button>}
      <button type="button" onClick={() => file.current?.click()} aria-label="Snap to shop" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/15"><Camera size={18} /></button>
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onSnap(f); e.target.value = ""; }} />
    </motion.form>
  );
}
