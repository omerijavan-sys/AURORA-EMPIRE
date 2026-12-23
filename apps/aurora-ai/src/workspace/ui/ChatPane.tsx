import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, AtSign, Ban, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, Clock, Eye, FileCode, GitCompare, Globe, ListChecks, Loader2, Lock, Play, Search, Send, Square, Wrench } from "lucide-react";
import AuroraAura from "@/components/AuroraAura";
import { streamingTool, stripTools, TOOLS } from "../tools";
import type { ToolRun, WsMsg } from "../store";
import { field, ghost } from "./kit";

const STATUS: Record<ToolRun["status"], { text: string; cls: string; icon: ReactNode }> = {
  waiting: { text: "Waiting for you", cls: "bg-amber-300/20 text-amber-100", icon: <Clock className="h-3 w-3" /> },
  running: { text: "Running", cls: "bg-cyan-400/15 text-cyan-100", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
  done: { text: "Done", cls: "bg-emerald-400/15 text-emerald-100", icon: <Check className="h-3 w-3" /> },
  error: { text: "Failed", cls: "bg-rose-500/20 text-rose-100", icon: <AlertTriangle className="h-3 w-3" /> },
  denied: { text: "Not allowed", cls: "bg-white/10 text-white/70", icon: <Ban className="h-3 w-3" /> },
  review: { text: "Waiting for review", cls: "bg-amber-300/20 text-amber-100", icon: <GitCompare className="h-3 w-3" /> },
  applied: { text: "Applied", cls: "bg-emerald-400/15 text-emerald-100", icon: <Check className="h-3 w-3" /> },
  later: { text: "Not set up yet", cls: "bg-white/10 text-white/60", icon: <Lock className="h-3 w-3" /> },
};
const toolIcon = (n: ToolRun["name"]) => n === "search" ? <Search className="h-3.5 w-3.5" /> : n === "read_file" || n === "list_files" ? <Eye className="h-3.5 w-3.5" />
  : n === "open_url" || n === "read_page" || n === "extract_text" ? <Globe className="h-3.5 w-3.5" /> : n === "plan" ? <ListChecks className="h-3.5 w-3.5" />
  : TOOLS[n]?.kind === "write" || n === "delete_file" ? <FileCode className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />;

/** One tool call in the chat: its name, input, status and result, opened by a tap. */
export function ToolCard({ run, onReview }: { run: ToolRun; onReview: () => void }) {
  const [open, setOpen] = useState(run.status === "error");
  const s = STATUS[run.status];
  const input = Object.entries(run.attrs).map(([k, v]) => `${k}: ${v}`).join("\n");
  return (
    <div className="mt-1.5 overflow-hidden rounded-xl border border-white/10 bg-black/25 text-[11px]">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left">
        <span className="text-cyan-200">{toolIcon(run.name)}</span>
        <span className="font-mono text-white/50">{run.name}</span>
        <span className="min-w-0 flex-1 truncate text-white/85">{run.summary}</span>
        <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 ${s.cls}`}>{s.icon}{s.text}</span>
        {open ? <ChevronDown className="h-3 w-3 shrink-0 text-white/40" /> : <ChevronRight className="h-3 w-3 shrink-0 text-white/40" />}
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-white/10 px-2.5 py-2">
          {input && <Block title="Input" text={input} />}
          {run.body && run.name !== "plan" && <Block title={run.name === "edit_file" ? "Edit" : "Content"} text={run.body} />}
          {run.result && <Block title="Result" text={run.result} />}
          {run.status === "review" && <button onClick={onReview} className={`${ghost} mt-1`}><GitCompare className="h-3.5 w-3.5" />Review the change</button>}
        </div>
      )}
    </div>
  );
}
const Block = ({ title, text }: { title: string; text: string }) => (
  <div><p className="mb-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/40">{title}</p>
    <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-2 font-mono text-[11px] text-white/80">{text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text}</pre></div>
);

export type ChatProps = {
  messages: WsMsg[]; busy: boolean; paths: string[]; locked: ReactNode | null;
  onSend: (text: string) => void; onStop: () => void; onResume: (() => void) | null; onReview: () => void;
  footer: ReactNode; projectName: string; hint?: ReactNode;
};

const SUGGEST = ["Build a landing page with a hero, features and a contact form", "Explain how this project is organised", "Find and fix bugs in the main file", "Write AURORA.md for this project"];

export default function ChatPane(p: ChatProps) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const shown = p.messages.filter((m) => !m.hidden);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [p.messages]);

  // @mentions: the word being typed at the caret
  const at = useMemo(() => { const before = text.slice(0, caret); const m = before.match(/(?:^|\s)@([\w./-]*)$/); return m ? { q: m[1], start: before.length - m[1].length - 1 } : null; }, [text, caret]);
  const options = useMemo(() => at ? p.paths.filter((x) => x.toLowerCase().includes(at.q.toLowerCase())).sort((a, b) => a.length - b.length).slice(0, 8) : [], [at, p.paths]);
  const choose = (path: string) => {
    if (!at) return;
    const next = `${text.slice(0, at.start)}@${path} ${text.slice(caret)}`;
    setText(next); const pos = at.start + path.length + 2; setCaret(pos);
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(pos, pos); });
  };
  const send = () => { const t = text.trim(); if (!t || p.busy || p.locked) return; p.onSend(t); setText(""); setCaret(0); };
  const last = shown[shown.length - 1];
  const live = p.busy && last?.role === "assistant" ? streamingTool(last.content) : null;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {!shown.length && (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-white/70">
            <AuroraAura size={88} />
            <p>What should Aurora build in <b>{p.projectName}</b>?</p>
            <div className="flex max-w-lg flex-wrap justify-center gap-2">
              {SUGGEST.map((s) => <button key={s} onClick={() => setText(s)} className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs">{s}</button>)}
            </div>
            {p.hint}
          </div>
        )}
        {shown.map((m, i) => m.note ? (
          <p key={m.id} className="mx-auto max-w-md rounded-xl bg-white/5 px-3 py-2 text-center text-[11px] text-white/60">{m.content}</p>
        ) : (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"} ${m.compacted ? "opacity-50" : ""}`}>
            <div className={`max-w-[94%] rounded-2xl px-3 py-2 text-sm aurora-glass ${m.role === "user" ? "aurora-glass-user" : ""}`}>
              {m.role === "user" ? <p className="whitespace-pre-wrap break-words">{m.content}</p> : (
                <>
                  {m.plan && m.plan.length > 0 && (
                    <div className="mb-2 rounded-xl bg-black/25 p-2 text-[12px]">
                      <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/50"><ListChecks className="h-3 w-3" />Plan</p>
                      {m.plan.map((s, k) => <p key={k} className="flex items-start gap-1.5">{s.done ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/40" />}<span className={s.done ? "text-white/60 line-through" : ""}>{s.text}</span></p>)}
                    </div>
                  )}
                  {stripTools(m.content) ? <div className="prose prose-sm prose-invert max-w-none break-words prose-pre:bg-black/40 prose-pre:text-[12px]"><ReactMarkdown remarkPlugins={[remarkGfm]}>{stripTools(m.content)}</ReactMarkdown></div>
                    : !m.tools?.length && (p.busy && i === shown.length - 1 ? <span className="flex items-center gap-2 text-white/70"><Loader2 className="h-4 w-4 animate-spin" />Thinking…</span> : m.error ? null : <span className="text-white/50">(no answer)</span>)}
                  {m.tools?.map((t) => <ToolCard key={t.id} run={t} onReview={p.onReview} />)}
                  {live && i === shown.length - 1 && <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-cyan-100"><Loader2 className="h-3 w-3 animate-spin" />{live.name === "write_file" ? "Writing" : live.name === "edit_file" ? "Editing" : "Preparing"} {live.path ?? live.name}…</p>}
                  {m.error && <p className="mt-1 flex items-start gap-1 text-[12px] text-rose-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{m.error}</p>}
                  {m.read && m.read.length > 0 && <p className="mt-1.5 text-[10px] text-white/45" title={m.read.join("\n")}>Aurora read: {m.read.slice(0, 6).join(", ")}{m.read.length > 6 ? ` and ${m.read.length - 6} more` : ""}</p>}
                </>
              )}
            </div>
          </div>
        ))}
        {p.onResume && !p.busy && <div className="flex justify-center"><button onClick={p.onResume} className={ghost}><Play className="h-3.5 w-3.5" />Resume the task</button></div>}
        <div ref={end} />
      </div>

      {p.locked}
      <div className="relative px-3 pb-1">
        {at && options.length > 0 && (
          <div className="absolute bottom-full left-3 z-20 mb-1 w-[min(22rem,90%)] overflow-hidden rounded-xl border border-white/15 bg-[#120f2e] shadow-2xl">
            <p className="flex items-center gap-1 px-2 pt-1.5 text-[10px] text-white/50"><AtSign className="h-3 w-3" />Show Aurora a file</p>
            {options.map((o, k) => <button key={o} onMouseDown={(e) => { e.preventDefault(); choose(o); }} className={`block w-full truncate px-2 py-1.5 text-left font-mono text-[11px] ${k === pick ? "bg-white/15" : "hover:bg-white/10"}`}>{o}</button>)}
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea ref={box} value={text} maxLength={8000} rows={2} placeholder="Ask Aurora to build, fix or explain… (@ adds a file)"
            onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart ?? e.target.value.length); setPick(0); }}
            onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
            onKeyDown={(e) => {
              if (at && options.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); setPick((pick + 1) % options.length); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); setPick((pick - 1 + options.length) % options.length); return; }
                if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); choose(options[pick] ?? options[0]); return; }
              }
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (!e.shiftKey && window.matchMedia("(min-width: 1024px)").matches))) { e.preventDefault(); send(); }
            }}
            className={`${field} resize-none`} />
          {p.busy ? <button onClick={p.onStop} aria-label="Stop" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15"><Square className="h-4 w-4" /></button>
            : <button onClick={send} disabled={!text.trim() || !!p.locked} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-black disabled:opacity-40"><Send className="h-4 w-4" /></button>}
        </div>
      </div>
      <div className="safe-area-bottom px-3 pb-2">{p.footer}</div>
    </div>
  );
}
