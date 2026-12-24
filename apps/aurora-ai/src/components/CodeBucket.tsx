import { createContext, isValidElement, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Check, Code2, Copy, Download, Eye, FileCode2, Maximize2, Pencil, RotateCcw, Send, X } from "lucide-react";
import { guardPreview } from "@/workspace/files";

/**
 * Code in Aurora's replies goes in a "bucket": a small card with the language, the file name, how many lines and the first
 * few of them. Opening it shows the whole code, with Copy, Download and, for HTML, CSS, JavaScript and SVG, a live Preview.
 * The preview runs in a sandboxed frame with no access to Aurora AI, the person's account or their storage.
 * Aurora AI: the code can be edited in the Edit tab; Copy, Download and Preview then use the edited code, and
 * "Ask Aurora about it" puts the edited code in the message box (the chat listens for "aurora:compose").
 */
export const COMPOSE_EVENT = "aurora:compose";

export interface Block { lang: string; code: string }

/** Every fenced block in a reply, in order, so an HTML preview can take in the CSS and JavaScript Aurora wrote beside it. */
export function codeBlocks(markdown: string): Block[] {
  const out: Block[] = [];
  const re = /^```[ \t]*([\w#+.-]*)[^\n]*\n([\s\S]*?)(?:^```[ \t]*$|$(?![\s\S]))/gm;
  for (let m; (m = re.exec(markdown)); ) out.push({ lang: norm(m[1]), code: m[2].replace(/\n$/, "") });
  return out;
}
const Siblings = createContext<Block[]>([]);
export const CodeSiblings = Siblings.Provider;

const ALIAS: Record<string, string> = { js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", py: "python", sh: "bash", shell: "bash", zsh: "bash", htm: "html", xml: "xml", yml: "yaml", md: "markdown", rb: "ruby", kt: "kotlin", rs: "rust", "c++": "cpp", cs: "csharp", "c#": "csharp", golang: "go", jsonc: "json", text: "", txt: "", plaintext: "" };
const norm = (l: string) => { const x = (l || "").toLowerCase().trim(); return ALIAS[x] ?? x; };
const EXT: Record<string, string> = { javascript: "js", typescript: "ts", jsx: "jsx", tsx: "tsx", python: "py", bash: "sh", html: "html", css: "css", json: "json", yaml: "yml", markdown: "md", ruby: "rb", kotlin: "kt", rust: "rs", cpp: "cpp", c: "c", csharp: "cs", go: "go", java: "java", php: "php", sql: "sql", swift: "swift", dart: "dart", svg: "svg", xml: "xml", scss: "scss", vue: "vue", r: "r", lua: "lua", powershell: "ps1", dockerfile: "Dockerfile" };
const LABEL: Record<string, string> = { javascript: "JavaScript", typescript: "TypeScript", jsx: "React JSX", tsx: "React TSX", python: "Python", bash: "Shell", html: "HTML", css: "CSS", json: "JSON", yaml: "YAML", markdown: "Markdown", cpp: "C++", csharp: "C#", php: "PHP", sql: "SQL", svg: "SVG", xml: "XML", scss: "SCSS", go: "Go", java: "Java", kotlin: "Kotlin", rust: "Rust", ruby: "Ruby", swift: "Swift", dart: "Dart", c: "C" };
const PREVIEW = new Set(["html", "css", "javascript", "svg"]);

/** Guesses the language of an unlabelled block, so plain ``` blocks of HTML or SVG can still be previewed. */
function sniff(code: string): string {
  const t = code.trimStart().slice(0, 300).toLowerCase();
  if (t.startsWith("<svg")) return "svg";
  if (t.startsWith("<!doctype html") || t.startsWith("<html") || /<(div|body|head|p|h1|button|section|main)\b/.test(t)) return "html";
  return "";
}
/** A file name for the code: one Aurora wrote above it ("// index.html", "# app.py"), else a plain one for the language. */
function fileName(code: string, lang: string): string {
  const first = code.split("\n", 1)[0].trim();
  const named = first.match(/^(?:\/\/|#|--|\/\*|<!--)\s*(?:file(?:name)?:\s*)?([\w./-]+\.[a-z0-9]{1,8})\b/i);
  if (named) return named[1].split("/").pop()!;
  const ext = EXT[lang];
  if (lang === "html") return "index.html";
  if (lang === "css") return "style.css";
  if (lang === "javascript") return "script.js";
  if (lang === "python") return "main.py";
  if (lang === "dockerfile") return "Dockerfile";
  return ext ? `aurora-code.${ext}` : "aurora-code.txt";
}

/**
 * The page the preview frame shows, guarded so a button or link in it (a "Get started" to "#" or "/", a form, code that
 * sets location) can't open Aurora AI or the AURORA EMPIRE site inside the frame: a srcdoc page resolves addresses
 * against this site's own address otherwise. See guardPreview.
 */
export function previewDoc(lang: string, code: string, siblings: Block[]): string { return guardPreview(rawPreviewDoc(lang, code, siblings)); }
function rawPreviewDoc(lang: string, code: string, siblings: Block[]): string {
  const console_ = `<script>(function(){var out=document.getElementById('__out');function show(k,a){if(!out)return;var d=document.createElement('div');d.className=k;d.textContent=Array.prototype.map.call(a,function(x){try{return typeof x==='object'?JSON.stringify(x,null,2):String(x)}catch(e){return String(x)}}).join(' ');out.appendChild(d)}['log','info','warn','error'].forEach(function(k){var o=console[k];console[k]=function(){show(k,arguments);o.apply(console,arguments)}});window.addEventListener('error',function(e){show('error',[e.message])})})()</script>`;
  const consoleCss = `<style>#__out{font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;padding:8px;margin:0;color:#111}#__out .error{color:#c00}#__out .warn{color:#a60}#__out:empty::before{content:'Console output shows here.';color:#888}</style>`;
  if (lang === "svg") return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#fff">${code}</body>`;
  if (lang === "css") return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${code}</style><body><header><nav><a href="#">Home</a> <a href="#">About</a></nav></header><main><h1>Heading one</h1><h2>Heading two</h2><p>A paragraph of text with <a href="#">a link</a> and <strong>bold words</strong>.</p><button>Button</button> <input placeholder="Input"><ul><li>List item</li><li>List item</li></ul><div class="card container box">A div with class card, container and box</div></main><footer>Footer</footer></body>`;
  if (lang === "javascript") return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">${consoleCss}<body><div id="app"></div><div id="root"></div><pre id="__out"></pre>${console_}<script>${code.replace(/<\/script/gi, "<\\/script")}</script></body>`;
  // HTML: take in the CSS and JavaScript Aurora wrote in the same reply, if the page doesn't already have its own
  let doc = /<html[\s>]/i.test(code) ? code : `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${code}</body></html>`;
  const css = siblings.filter((b) => b.lang === "css").map((b) => b.code).join("\n");
  const js = siblings.filter((b) => b.lang === "javascript").map((b) => b.code).join("\n;\n");
  if (css && !/<style[\s>]/i.test(code)) doc = /<\/head>/i.test(doc) ? doc.replace(/<\/head>/i, `<style>${css}</style></head>`) : `<style>${css}</style>${doc}`;
  if (js && !/<script[\s>](?![^>]*src=)/i.test(code)) {
    const s = `<script>${js.replace(/<\/script/gi, "<\\/script")}</script>`;
    doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${s}</body>`) : doc + s;
  }
  return doc;
}

function saveFile(name: string, text: string) {
  const type = name.endsWith(".html") ? "text/html" : name.endsWith(".svg") ? "image/svg+xml" : name.endsWith(".json") ? "application/json" : "text/plain";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
  toast.success(`Saved ${name}`);
}
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  }
}
const textOf = (n: ReactNode): string => typeof n === "string" || typeof n === "number" ? String(n)
  : Array.isArray(n) ? n.map(textOf).join("") : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : "";

/** ReactMarkdown's `pre`: turns every fenced code block into a bucket. Inline `code` stays as it is. */
export function MarkdownPre({ children }: { children?: ReactNode }) {
  const child = Array.isArray(children) ? children[0] : children;
  const cls = isValidElement(child) ? String((child.props as { className?: string }).className ?? "") : "";
  const code = textOf(isValidElement(child) ? (child.props as { children?: ReactNode }).children : children).replace(/\n$/, "");
  const lang = norm(cls.match(/language-([\w#+.-]+)/)?.[1] ?? "") || sniff(code);
  return <CodeBucket lang={lang} code={code} />;
}

export function CodeBucket({ lang, code: original }: { lang: string; code: string }) {
  const siblings = useContext(Siblings);
  const [open, setOpen] = useState<null | "code" | "preview" | "edit">(null);
  const [edited, setEdited] = useState<string | null>(null);
  const code = edited ?? original;
  const [copied, setCopied] = useState(false);
  const lines = code.split("\n");
  const name = fileName(code, lang);
  const canPreview = PREVIEW.has(lang) && code.trim().length > 0;
  const copy = async () => { if (await copyText(code)) { setCopied(true); toast.success("Code copied"); setTimeout(() => setCopied(false), 1500); } else toast.error("Couldn't copy"); };

  return (
    <div className="not-prose my-2 overflow-hidden rounded-2xl border border-white/15 bg-black/40" data-code-bucket>
      <div className="flex items-center border-b border-white/10">
      <button type="button" onClick={() => setOpen("code")} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left active:bg-white/5" aria-label={`Open ${name}`}>
        <FileCode2 className="h-4 w-4 shrink-0 text-cyan-300" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-xs font-semibold text-white">{name}</span>
          <span className="block text-[10px] text-white/50">{LABEL[lang] ?? (lang ? lang.toUpperCase() : "Code")} · {lines.length} line{lines.length === 1 ? "" : "s"}{edited !== null && <span className="ml-1 rounded-full bg-amber-300/20 px-1.5 font-semibold text-amber-200">Edited</span>}</span>
        </span>
        <Maximize2 className="h-3.5 w-3.5 shrink-0 text-white/50" />
      </button>
      {canPreview && <button type="button" onClick={() => setOpen("preview")} className="mr-2 inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-2.5 py-1 text-[11px] font-bold text-black"><Eye className="h-3 w-3" />Preview</button>}
      </div>
      <button type="button" onClick={() => setOpen("code")} className="relative block max-h-[5.5rem] w-full overflow-hidden text-left" tabIndex={-1} aria-hidden>
        <pre className="m-0 whitespace-pre bg-transparent px-3 py-2 font-mono text-[11px] leading-snug text-white/75">{lines.slice(0, 5).join("\n")}</pre>
        {lines.length > 4 && <span className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0b0a1c] to-transparent" />}
      </button>
      <div className="flex flex-wrap gap-1.5 border-t border-white/10 px-2 py-1.5">
        <button type="button" onClick={() => setOpen("code")} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold"><Code2 className="h-3 w-3" />Open</button>
        <button type="button" onClick={() => setOpen("edit")} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold"><Pencil className="h-3 w-3" />Edit</button>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold">{copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}Copy</button>
        <button type="button" onClick={() => saveFile(name, code)} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold"><Download className="h-3 w-3" />Download</button>
      </div>
      {open && <CodeSheet name={name} lang={lang} code={code} siblings={siblings} tab={open} onTab={setOpen} canPreview={canPreview} onCopy={copy} copied={copied} onClose={() => setOpen(null)}
        edited={edited !== null} onEdit={(t) => setEdited(t === original ? null : t)} />}
    </div>
  );
}

type Tab = "code" | "preview" | "edit";
function CodeSheet({ name, lang, code, siblings, tab, onTab, canPreview, onCopy, copied, onClose, edited, onEdit }: {
  name: string; lang: string; code: string; siblings: Block[]; tab: Tab; onTab: (t: Tab) => void;
  canPreview: boolean; onCopy: () => void; copied: boolean; onClose: () => void;
  edited: boolean; onEdit: (code: string | null) => void;
}) {
  const ask = () => {
    const fence = "```" + (lang || "");
    window.dispatchEvent(new CustomEvent(COMPOSE_EVENT, { detail: `I edited ${name}. Please check it and tell me what to improve:\n\n${fence}\n${code}\n\`\`\`` }));
    onClose();
  };
  // Tab in the editor indents instead of leaving it
  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd;
    onEdit(code.slice(0, a) + "  " + code.slice(b));
    requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + 2; });
  };
  const [wrap, setWrap] = useState(false);
  const [run, setRun] = useState(0);
  const doc = useMemo(() => canPreview ? previewDoc(lang, code, siblings) : "", [canPreview, lang, code, siblings]);
  // a link or button to another page: this code has no other pages, so the preview stays and says where it goes
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const d = e.data as { auroraPreview?: string; href?: string } | null;
      const f = document.querySelector<HTMLIFrameElement>(`iframe[title="Preview of ${CSS.escape(name)}"]`);
      if (!d || d.auroraPreview !== "go" || !f || e.source !== f.contentWindow) return;
      toast(`This goes to “${String(d.href).slice(0, 80)}”, a page that isn't part of this code, so the preview stays here.`);
    };
    addEventListener("message", on); return () => removeEventListener("message", on);
  }, [name]);
  const lines = code.split("\n");
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const tabBtn = (t: Tab, label: string, Icon: typeof Code2) => (
    <button type="button" role="tab" aria-selected={tab === t} onClick={() => onTab(t)} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${tab === t ? "bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black" : "bg-white/10"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[120] flex flex-col bg-[#07061a] text-white" role="dialog" aria-modal="true" aria-label={name}>
      <div className="safe-area-top flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        <div className="min-w-0 flex-1"><p className="truncate font-mono text-sm font-semibold">{name}</p><p className="text-[10px] text-white/50">{LABEL[lang] ?? (lang ? lang.toUpperCase() : "Code")} · {lines.length} lines</p></div>
        <button type="button" onClick={onCopy} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">{copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}Copy</button>
        <button type="button" onClick={() => saveFile(name, code)} aria-label="Download" className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold"><Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Download</span></button>
      </div>
      <div className="flex items-center gap-1.5 px-3 py-2" role="tablist">
        {tabBtn("code", "Code", Code2)}
        {tabBtn("edit", "Edit", Pencil)}
        {canPreview && tabBtn("preview", "Preview", Eye)}
        <span className="ml-auto" />
        {tab === "code" ? <button type="button" onClick={() => setWrap((w) => !w)} aria-pressed={wrap} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold">{wrap ? "No wrap" : "Wrap lines"}</button>
          : tab === "edit" ? (edited && <button type="button" onClick={() => onEdit(null)} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold"><RotateCcw className="h-3 w-3" />Undo my edits</button>)
          : <button type="button" onClick={() => setRun((r) => r + 1)} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold">Run again</button>}
      </div>
      {tab === "edit" ? (
        <div className="safe-area-bottom flex min-h-0 flex-1 flex-col bg-black/40">
          <textarea value={code} onChange={(e) => onEdit(e.target.value)} onKeyDown={onKey} spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={`Edit ${name}`}
            className="min-h-0 w-full flex-1 resize-none bg-transparent p-3 font-mono text-[12px] leading-relaxed text-white/90 outline-none" />
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-2">
            <span className="text-[11px] text-white/45">{edited ? "Copy, Download and Preview use your edits." : "Type to change the code."}</span>
            <button type="button" onClick={ask} disabled={!edited} className="ml-auto inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40"><Send className="h-3.5 w-3.5" />Ask Aurora about it</button>
          </div>
        </div>
      ) : tab === "code" || !canPreview ? (
        <div className="min-h-0 flex-1 overflow-auto bg-black/40">
          <table className="border-collapse font-mono text-[12px] leading-relaxed"><tbody>
            {lines.map((l, i) => (
              <tr key={i}><td className="select-none border-r border-white/10 px-2 text-right align-top text-white/30">{i + 1}</td>
                <td className={`px-3 text-white/90 ${wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre"}`}>{l || " "}</td></tr>
            ))}
          </tbody></table>
        </div>
      ) : (
        <div className="safe-area-bottom min-h-0 flex-1 bg-white">
          <iframe key={run} title={`Preview of ${name}`} srcDoc={doc} sandbox="allow-scripts allow-modals allow-forms allow-popups" className="h-full w-full border-0 bg-white" />
        </div>
      )}
    </div>,
    document.body,
  );
}
