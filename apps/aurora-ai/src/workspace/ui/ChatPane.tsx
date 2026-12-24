import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, AtSign, Ban, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, Clock, Copy, Eye, FileCode, FileText, GitCompare, Globe, Hammer, ListChecks, Loader2, Lock, Map as MapIcon, Play, Search, Send, Slash, Square, TerminalSquare, Wrench } from "lucide-react";
import { suggest, type Command } from "../commands";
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
  skipped: { text: "Skipped", cls: "bg-white/10 text-white/60", icon: <Circle className="h-3 w-3" /> },
};
const toolIcon = (n: ToolRun["name"]) => n === "search" || n === "search_code" ? <Search className="h-3.5 w-3.5" /> : n === "read_file" || n === "list_files" ? <Eye className="h-3.5 w-3.5" />
  : n === "open_url" || n === "read_page" || n === "extract_text" || n === "browser_open" || n === "browser_read" ? <Globe className="h-3.5 w-3.5" /> : n === "plan" ? <ListChecks className="h-3.5 w-3.5" />
  : n === "run_command" || n === "start_preview" || n === "test_program" || n === "read_terminal_logs" ? <TerminalSquare className="h-3.5 w-3.5" />
  : TOOLS[n]?.kind === "write" || n === "delete_file" ? <FileCode className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />;

/** One tool call in the chat: what it does, its status and (for a file) the lines changed; a tap opens the diff or output. */
export function ToolCard({ run, onReview, onOpenFile }: { run: ToolRun; onReview: () => void; onOpenFile?: (path: string) => void }) {
  const [open, setOpen] = useState(run.status === "error");
  const s = STATUS[run.status];
  const f = run.file;
  const input = Object.entries(run.attrs).map(([k, v]) => `${k}: ${v}`).join("\n");
  const title = f ? `${f.deleted ? "Deleted" : f.created ? (run.intercepted ? "Wrote" : "Created") : run.name === "edit_file" ? "Edited" : "Wrote"} ${f.path}${f.deleted ? "" : ` (${f.lines} line${f.lines === 1 ? "" : "s"})`}` : run.summary;
  return (
    <div className="mt-1.5 min-w-0 overflow-hidden rounded-xl border border-white/10 bg-black/25 text-[11px]">
      <button onClick={() => setOpen(!open)} className="flex w-full min-w-0 items-center gap-2 px-2.5 py-1.5 text-left">
        <span className="text-cyan-200">{toolIcon(run.name)}</span>
        <span className="min-w-0 flex-1 truncate text-white/85">{title}</span>
        {f && !f.deleted && <span className="shrink-0 font-mono text-[10px]"><span className="text-emerald-300">+{f.added}</span> <span className="text-rose-300">−{f.removed}</span></span>}
        {run.intercepted && <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] text-white/60" title="Aurora wrote this code in her reply; the Workspace saved it to the file instead">from reply</span>}
        <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 ${s.cls}`}>{s.icon}<span className="hidden sm:inline">{s.text}</span></span>
        {open ? <ChevronDown className="h-3 w-3 shrink-0 text-white/40" /> : <ChevronRight className="h-3 w-3 shrink-0 text-white/40" />}
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-white/10 px-2.5 py-2">
          {f ? <DiffBlock text={f.diff} /> : <>
            {input && <Block title="Input" text={input} />}
            {run.body && run.name !== "plan" && <Block title={run.name === "edit_file" ? "Edit" : "Content"} text={run.body} />}
          </>}
          {run.result && (!f || run.status === "error") && <Block title={run.name === "run_command" || run.name === "read_terminal_logs" || run.name === "start_preview" || run.name === "test_program" ? "Output" : "Result"} text={run.result} />}
          <div className="flex flex-wrap gap-1.5">
            {f && !f.deleted && onOpenFile && <button onClick={() => onOpenFile(f.path)} className={ghost}><FileText className="h-3.5 w-3.5" />Open {f.path.split("/").pop()}</button>}
            {run.status === "review" && <button onClick={onReview} className={ghost}><GitCompare className="h-3.5 w-3.5" />Review the change</button>}
          </div>
        </div>
      )}
    </div>
  );
}
const DiffBlock = ({ text }: { text: string }) => (
  <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-all rounded-lg bg-black/30 p-2 font-mono text-[11px] leading-snug">
    {text.split("\n").slice(0, 400).map((l, i) => <span key={i} className={`block ${l.startsWith("+") ? "bg-emerald-400/10 text-emerald-200" : l.startsWith("-") ? "bg-rose-500/10 text-rose-200" : "text-white/55"}`}>{l || " "}</span>)}
  </pre>
);

/** A code block in Aurora's words: wrapped, with Copy; over 15 lines it stays folded, with "View in file" when it is one. */
export const FOLD_LINES = 15;
function CodeBlock({ code, lang, file, onOpenFile }: { code: string; lang: string; file: string | null; onOpenFile?: (path: string) => void }) {
  const lines = code.replace(/\n$/, "").split("\n").length;
  const [shown, setShown] = useState(lines <= FOLD_LINES);
  const [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); };
  return (
    <div className="not-prose my-1.5 min-w-0 max-w-full overflow-hidden rounded-xl border border-white/10 bg-black/40">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-2 py-1 text-[10px] text-white/55">
        <FileCode className="h-3 w-3" /><span className="min-w-0 flex-1 truncate">{lang || "code"} · {lines} line{lines === 1 ? "" : "s"}{file ? ` · ${file}` : ""}</span>
        {file && onOpenFile && <button onClick={() => onOpenFile(file)} className="rounded-full bg-cyan-400/15 px-2 py-0.5 text-cyan-100">View in file</button>}
        {lines > FOLD_LINES && <button onClick={() => setShown(!shown)} className="rounded-full bg-white/10 px-2 py-0.5">{shown ? "Hide" : "Show"}</button>}
        <button onClick={copy} aria-label="Copy code" title="Copy" className="rounded-full p-1 hover:bg-white/10">{copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}</button>
      </div>
      {shown && <pre className="max-h-80 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words p-2 font-mono text-[12px] leading-snug text-white/85" style={{ overflowWrap: "anywhere" }}><code>{code}</code></pre>}
    </div>
  );
}
const extOf = (p: string) => p.slice(p.lastIndexOf(".") + 1).toLowerCase();
const LANG_EXT: Record<string, string[]> = { html: ["html", "htm"], css: ["css", "scss"], js: ["js", "mjs", "jsx"], javascript: ["js", "mjs", "jsx"], jsx: ["jsx", "js"], ts: ["ts", "tsx"], typescript: ["ts", "tsx"], tsx: ["tsx", "ts"], json: ["json"], py: ["py"], python: ["py"], md: ["md"], markdown: ["md"] };
/** The project file a code block most likely is: one the same message wrote with a matching extension, or one named just before it. */
function fileFor(lang: string, code: string, m: WsMsg, paths: string[]): string | null {
  const wanted = LANG_EXT[lang] ?? [];
  const written = (m.tools ?? []).map((t) => t.file?.path).filter((p): p is string => !!p && !!wanted.length && wanted.includes(extOf(p)));
  if (written.length === 1) return written[0];
  const first = /^\s*(?:\/\/|#|<!--|\/\*)\s*([\w@./-]+\.\w+)/.exec(code)?.[1];
  if (first && paths.includes(first)) return first;
  const same = paths.filter((p) => wanted.includes(extOf(p)));
  return same.length === 1 ? same[0] : written[0] ?? null;
}
const Block = ({ title, text }: { title: string; text: string }) => (
  <div><p className="mb-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/40">{title}</p>
    <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-2 font-mono text-[11px] text-white/80">{text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text}</pre></div>
);

export type ChatProps = {
  messages: WsMsg[]; busy: boolean; paths: string[]; locked: ReactNode | null;
  onSend: (text: string) => void; onStop: () => void; onResume: (() => void) | null; onReview: () => void; onOpenFile?: (path: string) => void;
  footer: ReactNode; projectName: string; hint?: ReactNode;
  /** 3.8: slash commands (built-in and the project's own), Plan mode, and "Build it" under a plan */
  commands?: Command[]; planMode?: boolean; onTogglePlan?: () => void; onBuild?: () => void;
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
  // slash commands: shown while the command's name is typed
  const slash = useMemo(() => at ? [] : suggest(text, p.commands ?? []), [at, text, p.commands]);
  const pickCommand = (c: Command) => { const next = `/${c.name}${c.args ? " " : ""}`; setText(next); setCaret(next.length); setPick(0); requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(next.length, next.length); }); };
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
          <p key={m.id} className={`mx-auto max-w-md rounded-xl bg-white/5 px-3 py-2 text-[11px] text-white/60 ${m.content.includes("\n") ? "whitespace-pre-line text-left" : "text-center"}`}>{m.content}</p>
        ) : (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"} ${m.compacted ? "opacity-50" : ""}`}>
            <div className={`min-w-0 max-w-[94%] overflow-hidden rounded-2xl px-3 py-2 text-sm aurora-glass ${m.role === "user" ? "aurora-glass-user" : ""}`}>
              {m.role === "user" ? <p className="whitespace-pre-wrap break-words">{m.content}</p> : (
                <>
                  {m.plan && m.plan.length > 0 && (
                    <div className="mb-2 rounded-xl bg-black/25 p-2 text-[12px]">
                      <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/50"><ListChecks className="h-3 w-3" />Plan</p>
                      {m.plan.map((s, k) => <p key={k} className="flex items-start gap-1.5">{s.done ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" /> : <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/40" />}<span className={s.done ? "text-white/60 line-through" : ""}>{s.text}</span></p>)}
                    </div>
                  )}
                  {stripTools(m.content) ? <div className="prose prose-sm prose-invert min-w-0 max-w-none break-words [overflow-wrap:anywhere]"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                    pre: ({ children }) => {
                      const el = (Array.isArray(children) ? children[0] : children) as { props?: { className?: string; children?: ReactNode } } | undefined;
                      const code = String(el?.props?.children ?? "");
                      const lang = /language-([\w+#-]+)/.exec(el?.props?.className ?? "")?.[1]?.toLowerCase() ?? "";
                      return <CodeBlock code={code} lang={lang} file={code.split("\n").length > FOLD_LINES ? fileFor(lang, code, m, p.paths) : null} onOpenFile={p.onOpenFile} />;
                    },
                    code: ({ children, className }) => <code className={`${className ?? ""} break-words rounded bg-black/30 px-1 [overflow-wrap:anywhere]`}>{children}</code>,
                  }}>{stripTools(m.content)}</ReactMarkdown></div>
                    : !m.tools?.length && (p.busy && i === shown.length - 1 ? <span className="flex items-center gap-2 text-white/70"><Loader2 className="h-4 w-4 animate-spin" />Thinking…</span> : m.error ? null : <span className="text-white/50">(no answer)</span>)}
                  {m.tools?.map((t) => <ToolCard key={t.id} run={t} onReview={p.onReview} onOpenFile={p.onOpenFile} />)}
                  {live && i === shown.length - 1 && <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-cyan-100"><Loader2 className="h-3 w-3 animate-spin" />{live.name === "write_file" ? "Writing" : live.name === "edit_file" ? "Editing" : "Preparing"} {live.path ?? live.name}…</p>}
                  {m.error && <p className="mt-1 flex items-start gap-1 text-[12px] text-rose-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{m.error}</p>}
                  {m.read && m.read.length > 0 && <p className="mt-1.5 text-[10px] text-white/45" title={m.read.join("\n")}>Aurora read: {m.read.slice(0, 6).join(", ")}{m.read.length > 6 ? ` and ${m.read.length - 6} more` : ""}</p>}
                  {m.planned && i === shown.length - 1 && !p.busy && p.onBuild && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                      <button onClick={p.onBuild} className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1.5 text-xs font-semibold text-black"><Hammer className="h-3.5 w-3.5" />Build it</button>
                      <span className="text-[11px] text-white/50">or reply to change the plan first</span>
                    </div>
                  )}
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
        {slash.length > 0 && (
          <div className="absolute bottom-full left-3 z-20 mb-1 max-h-72 w-[min(26rem,92%)] overflow-y-auto rounded-xl border border-white/15 bg-[#120f2e] shadow-2xl">
            <p className="flex items-center gap-1 px-2 pt-1.5 text-[10px] text-white/50"><Slash className="h-3 w-3" />Commands</p>
            {slash.map((c, k) => (
              <button key={c.name} onMouseDown={(e) => { e.preventDefault(); pickCommand(c); }} className={`flex w-full items-baseline gap-2 px-2 py-1.5 text-left text-[11px] ${k === pick ? "bg-white/15" : "hover:bg-white/10"}`}>
                <span className="shrink-0 font-mono text-cyan-100">/{c.name}{c.args ? <span className="text-white/40"> {c.args}</span> : null}</span>
                <span className="min-w-0 truncate text-white/55">{c.about}</span>
                {c.custom && <span className="ml-auto shrink-0 rounded-full bg-white/10 px-1.5 text-[9px] text-white/50">project</span>}
              </button>
            ))}
          </div>
        )}
        {p.planMode && (
          <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-[11px] text-amber-50">
            <MapIcon className="h-3.5 w-3.5 shrink-0 text-amber-200" /><span className="flex-1">Plan mode: Aurora reads and plans, and changes nothing until you tap Build it.</span>
            {p.onTogglePlan && <button onClick={p.onTogglePlan} className="shrink-0 rounded-full bg-white/10 px-2 py-0.5">Turn off</button>}
          </div>
        )}
        {at && options.length > 0 && (
          <div className="absolute bottom-full left-3 z-20 mb-1 w-[min(22rem,90%)] overflow-hidden rounded-xl border border-white/15 bg-[#120f2e] shadow-2xl">
            <p className="flex items-center gap-1 px-2 pt-1.5 text-[10px] text-white/50"><AtSign className="h-3 w-3" />Show Aurora a file</p>
            {options.map((o, k) => <button key={o} onMouseDown={(e) => { e.preventDefault(); choose(o); }} className={`block w-full truncate px-2 py-1.5 text-left font-mono text-[11px] ${k === pick ? "bg-white/15" : "hover:bg-white/10"}`}>{o}</button>)}
          </div>
        )}
        <div className="flex items-end gap-2">
          {p.onTogglePlan && !p.planMode && <button onClick={p.onTogglePlan} title="Plan mode: Aurora plans first and changes nothing until you approve" aria-label="Turn Plan mode on" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/70"><MapIcon className="h-4 w-4" /></button>}
          <textarea ref={box} value={text} maxLength={8000} rows={2} placeholder={p.planMode ? "Describe what you want; Aurora plans it first… (/ for commands)" : "Ask Aurora to build, fix or explain… (@ adds a file, / for commands)"}
            onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart ?? e.target.value.length); setPick(0); }}
            onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
            onKeyDown={(e) => {
              if (slash.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); setPick((pick + 1) % slash.length); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); setPick((pick - 1 + slash.length) % slash.length); return; }
                if (e.key === "Tab" || (e.key === "Enter" && !slash.some((c) => `/${c.name}` === text.trim()))) { e.preventDefault(); pickCommand(slash[pick] ?? slash[0]); return; }
              }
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
