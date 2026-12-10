"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { copyText } from "@/lib/download";

export function CopyButton({ value, label = "Copy", className = "" }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(value)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }
      }}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-white/75 transition hover:bg-white/10 hover:text-white active:scale-95 ${className}`}
      aria-label={`${label}: ${value}`}
    >
      {copied ? <Check className="size-3.5 text-emerald" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : label}
    </button>
  );
}
