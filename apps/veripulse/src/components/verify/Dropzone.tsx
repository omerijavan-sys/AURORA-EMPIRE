"use client";

import { UploadCloud } from "lucide-react";
import { useRef, useState } from "react";

/** Drag-and-drop (or tap to pick) for any files. Nothing is uploaded: files are read in memory by the page. */
export function Dropzone({ onFiles, compact = false, title = "Drop media and its .veripulse.json receipt" }: { onFiles: (files: File[]) => void; compact?: boolean; title?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
      }}
      className={`group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed text-center transition ${
        compact ? "gap-2 p-5" : "gap-3 p-10 sm:p-14"
      } ${over ? "border-cyan bg-cyan/10" : "border-white/15 bg-white/[0.03] hover:border-white/30 hover:bg-white/5"}`}
    >
      <span className={`grid place-items-center rounded-2xl border border-white/10 bg-white/5 transition group-hover:scale-105 ${compact ? "size-10" : "size-14"}`}>
        <UploadCloud className={`${compact ? "size-5" : "size-7"} ${over ? "text-cyan" : "text-white/70"}`} />
      </span>
      <div>
        <p className={`${compact ? "text-sm" : "text-base"} font-semibold`}>
          {over ? "Release to check" : title}
        </p>
        <p className="mt-1 text-xs text-white/45">Any photo, audio, video, document or file · or tap to choose · never uploaded</p>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onFiles([...e.target.files]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
