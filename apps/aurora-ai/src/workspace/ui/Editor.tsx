import { useEffect, useRef, useState } from "react";
import MonacoEditor, { DiffEditor, loader, type BeforeMount, type OnMount } from "@monaco-editor/react";
import { Loader2 } from "lucide-react";

/**
 * The code editor: Monaco (the editor of VS Code), loaded from jsDelivr the first time the Workspace opens a file, so the
 * app itself stays small. If Monaco can't load (offline), a plain text editor takes its place, so files can still be edited.
 */
loader.config({ paths: { vs: "https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs" } });

let state: "loading" | "ready" | "failed" = "loading";
const waiting = new Set<() => void>();
const timer = setTimeout(() => { if (state === "loading") { state = "failed"; waiting.forEach((f) => f()); } }, 20000);
loader.init().then(() => { clearTimeout(timer); state = "ready"; waiting.forEach((f) => f()); }).catch(() => { clearTimeout(timer); state = "failed"; waiting.forEach((f) => f()); });
const useMonaco = () => {
  const [s, setS] = useState(state);
  useEffect(() => { const f = () => setS(state); waiting.add(f); f(); return () => { waiting.delete(f); }; }, []);
  return s;
};

const defineTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme("aurora", {
    base: "vs-dark", inherit: true, rules: [{ token: "comment", foreground: "8b86b8", fontStyle: "italic" }],
    colors: { "editor.background": "#0b0a20", "editor.lineHighlightBackground": "#ffffff0a", "editorGutter.background": "#0b0a20", "editor.selectionBackground": "#7c3aed55", "diffEditor.insertedTextBackground": "#22d3ee26", "diffEditor.removedTextBackground": "#f43f5e2e" },
  });
};
const OPTIONS = { fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, wordWrap: "on" as const, tabSize: 2, automaticLayout: true, fontLigatures: true, padding: { top: 8 }, smoothScrolling: true };
const Loading = () => <div className="flex h-full items-center justify-center gap-2 text-xs text-white/60"><Loader2 className="h-4 w-4 animate-spin" />Loading the editor…</div>;

export function CodeEditor({ path, value, language, onChange, onSave, readOnly }: { path: string; value: string; language: string; onChange: (v: string) => void; onSave: () => void; readOnly?: boolean }) {
  const s = useMonaco();
  const save = useRef(onSave); save.current = onSave;
  const mount: OnMount = (editor, monaco) => { editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => save.current()); };
  if (s === "failed") return (
    <textarea value={value} readOnly={readOnly} spellCheck={false} onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); onSave(); } }}
      aria-label={`Editing ${path}`} className="h-full w-full resize-none bg-[#0b0a20] p-3 font-mono text-[12px] leading-relaxed text-white outline-none" />
  );
  return <MonacoEditor path={path} value={value} language={language} theme="aurora" beforeMount={defineTheme} onMount={mount} loading={<Loading />}
    onChange={(v) => onChange(v ?? "")} options={{ ...OPTIONS, readOnly }} />;
}

export function CodeDiff({ path, original, modified, language, inline }: { path: string; original: string; modified: string; language: string; inline?: boolean }) {
  const s = useMonaco();
  if (s === "failed") return <PlainDiff original={original} modified={modified} />;
  return <DiffEditor key={path} original={original} modified={modified} language={language} theme="aurora" beforeMount={defineTheme} loading={<Loading />}
    options={{ ...OPTIONS, readOnly: true, renderSideBySide: !inline, originalEditable: false }} />;
}

/** A line diff without Monaco, for when it can't load. */
function PlainDiff({ original, modified }: { original: string; modified: string }) {
  const a = original.split("\n"), b = modified.split("\n");
  const set = new Set(a);
  const keep = new Set(b);
  return (
    <pre className="h-full overflow-auto bg-[#0b0a20] p-3 font-mono text-[12px] leading-relaxed">
      {a.filter((l) => !keep.has(l)).map((l, i) => <div key={`d${i}`} className="bg-rose-500/15 text-rose-100">- {l}</div>)}
      {b.map((l, i) => <div key={`a${i}`} className={set.has(l) ? "text-white/70" : "bg-cyan-400/15 text-cyan-100"}>{set.has(l) ? "  " : "+ "}{l}</div>)}
    </pre>
  );
}
