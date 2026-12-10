"use client";

import { ChevronDown, ChevronRight, ChevronUp, Ban, TerminalSquare } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconButton } from "../ui/buttons";

export interface ConsoleEntry {
  id: number;
  kind: "log" | "info" | "warn" | "error" | "debug" | "result" | "input" | "system";
  text: string;
  count: number;
}

const STYLE: Record<ConsoleEntry["kind"], string> = {
  log: "text-zinc-200",
  info: "text-sky-300",
  debug: "text-zinc-500",
  warn: "border-l-2 border-amber-400/70 bg-amber-500/5 text-amber-200",
  error: "border-l-2 border-red-500/80 bg-red-500/[0.07] text-red-300",
  result: "text-amber-300",
  input: "text-zinc-500",
  system: "text-zinc-500 italic",
};

interface Props {
  entries: ConsoleEntry[];
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
  onEval: (code: string) => void;
  prompt: string;
  placeholder: string;
  status: string;
}

export function ConsolePanel({ entries, open, onToggle, onClear, onEval, prompt, placeholder, status }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const history = useRef<string[]>([]);
  const cursor = useRef(-1);
  const errors = entries.filter((e) => e.kind === "error").reduce((n, e) => n + e.count, 0);
  const warns = entries.filter((e) => e.kind === "warn").reduce((n, e) => n + e.count, 0);

  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries, open]);

  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const code = input.trim();
      if (!code) return;
      history.current = [code, ...history.current.filter((h) => h !== code)].slice(0, 50);
      cursor.current = -1;
      setInput("");
      onEval(code);
    } else if (e.key === "ArrowUp" && !input.includes("\n")) {
      const next = Math.min(cursor.current + 1, history.current.length - 1);
      if (next >= 0) {
        e.preventDefault();
        cursor.current = next;
        setInput(history.current[next]);
      }
    } else if (e.key === "ArrowDown" && !input.includes("\n")) {
      e.preventDefault();
      cursor.current = Math.max(cursor.current - 1, -1);
      setInput(cursor.current < 0 ? "" : history.current[cursor.current]);
    }
  };

  return (
    <section aria-label="Console" className="flex h-full min-h-0 flex-col bg-[#09090b]">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-white/5 px-2">
        <button onClick={onToggle} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium text-zinc-300 hover:bg-white/5">
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <TerminalSquare className="h-3.5 w-3.5 text-gold" />
          Console
        </button>
        {errors > 0 && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">{errors} error{errors > 1 ? "s" : ""}</span>}
        {warns > 0 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">{warns} warning{warns > 1 ? "s" : ""}</span>}
        {status && (
          <span className="ml-1 flex min-w-0 items-center gap-1.5 truncate text-[11px] text-zinc-500">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-gold" />
            {status}
          </span>
        )}
        <span className="ml-auto" />
        <IconButton label="Clear console" className="h-7 w-7" onClick={onClear}>
          <Ban className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label={open ? "Collapse console" : "Expand console"} className="h-7 w-7" onClick={onToggle}>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </IconButton>
      </header>
      {open && (
        <>
          <div ref={list} role="log" className="min-h-0 flex-1 overflow-y-auto py-1 font-mono text-[12px] leading-relaxed">
            {entries.length === 0 && <p className="px-3 py-2 text-zinc-600">Console output appears here.</p>}
            {entries.map((e) => (
              <div key={e.id} className={`flex gap-2 whitespace-pre-wrap break-words px-3 py-0.5 ${STYLE[e.kind]}`}>
                <span className="w-3 shrink-0 select-none text-zinc-600">{e.kind === "input" ? prompt : e.kind === "result" ? "←" : ""}</span>
                <span className="min-w-0 flex-1">{e.text}</span>
                {e.count > 1 && <span className="h-fit shrink-0 rounded-full bg-white/10 px-1.5 text-[10px] text-zinc-300">{e.count}</span>}
              </div>
            ))}
          </div>
          <div className="flex shrink-0 items-start gap-2 border-t border-white/5 px-3 py-1.5 font-mono text-[12px]">
            <span className="select-none pt-0.5 text-gold">{prompt}</span>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={key}
              rows={Math.min(5, input.split("\n").length)}
              spellCheck={false}
              aria-label="Console input"
              placeholder={placeholder}
              className="min-w-0 flex-1 resize-none bg-transparent pt-0.5 text-zinc-100 outline-none placeholder:text-zinc-600"
            />
          </div>
        </>
      )}
    </section>
  );
}
