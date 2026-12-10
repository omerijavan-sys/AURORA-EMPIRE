"use client";

import { FileAudio, Loader2, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";
import { ACCEPTED_AUDIO, addAudio, isAudioFile } from "@/lib/vault/actions";

export function Dropzone({ onSaved }: { onSaved: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = async (files: FileList | File[] | null) => {
    const list = [...(files ?? [])];
    if (!list.length) return;
    setError(null);
    const audio = list.filter(isAudioFile);
    if (!audio.length) return setError("That isn't an audio file. Drop .mp3, .wav, .m4a or .webm.");
    setBusy(true);
    try {
      let last = "";
      for (const f of audio) last = await addAudio(f, { source: "upload", fileName: f.name, mimeType: f.type });
      if (audio.length < list.length) setError(`${list.length - audio.length} non-audio file(s) skipped.`);
      onSaved(last);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <section aria-label="Audio dropzone">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files);
        }}
        className={`glass-panel group flex w-full flex-col items-center justify-center gap-3 rounded-[32px] border-dashed p-6 text-center transition sm:min-h-[220px] ${
          over ? "!border-cyan/70 glow-cyan" : "hover:!border-white/25"
        }`}
      >
        <span className={`grid size-14 place-items-center rounded-2xl border transition ${over ? "border-cyan/50 bg-cyan/15 text-cyan" : "border-white/10 bg-white/5 text-white/70 group-hover:text-white"}`}>
          {busy ? <Loader2 className="size-7 animate-spin" /> : over ? <FileAudio className="size-7" /> : <UploadCloud className="size-7" />}
        </span>
        <span className="text-base font-semibold">{busy ? "Saving to your vault…" : "Drop an audio file"}</span>
        <span className="text-xs text-white/45">MP3 · WAV · M4A · WebM (also OGG, AAC, FLAC) · up to 500 MB</span>
        <span className="text-[11px] text-white/35">or click to browse. Files stay on this device.</span>
      </button>
      <input ref={input} type="file" accept={ACCEPTED_AUDIO} multiple className="hidden" onChange={(e) => void take(e.target.files)} />
      {error && <p className="mt-3 rounded-2xl border border-crimson/40 bg-crimson/10 p-3 text-xs text-crimson">{error}</p>}
    </section>
  );
}
