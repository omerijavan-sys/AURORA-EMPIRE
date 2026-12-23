/** Aurora Workspace file helpers: the tree, languages, secrets, uploads and the static preview. Pure functions only. */

export type Entry = { path: string; kind: "file" | "folder"; content: string };
export type TreeNode = { name: string; path: string; kind: "file" | "folder"; children: TreeNode[] };

/** A folder tree from flat paths (folders that only exist because files are in them included), folders first. */
export function buildTree(entries: { path: string; kind: "file" | "folder" }[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", kind: "folder", children: [] };
  const folder = (path: string): TreeNode => {
    if (!path) return root;
    const parentPath = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    const parent = folder(parentPath);
    let node = parent.children.find((c) => c.path === path && c.kind === "folder");
    if (!node) { node = { name: path.split("/").pop()!, path, kind: "folder", children: [] }; parent.children.push(node); }
    return node;
  };
  for (const e of entries) {
    if (e.kind === "folder") { folder(e.path); continue; }
    const dir = e.path.includes("/") ? e.path.slice(0, e.path.lastIndexOf("/")) : "";
    const parent = folder(dir);
    if (!parent.children.some((c) => c.path === e.path)) parent.children.push({ name: e.path.split("/").pop()!, path: e.path, kind: "file", children: [] });
  }
  const sort = (n: TreeNode) => { n.children.sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1); n.children.forEach(sort); };
  sort(root);
  return root.children;
}

/** Monaco's language for a file. */
export function languageOf(path: string): string {
  const base = path.toLowerCase().split("/").pop() ?? "";
  const ext = base.includes(".") ? base.slice(base.lastIndexOf(".") + 1) : "";
  const map: Record<string, string> = {
    html: "html", htm: "html", css: "css", scss: "scss", less: "less", js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
    ts: "typescript", tsx: "typescript", mts: "typescript", json: "json", md: "markdown", markdown: "markdown", py: "python", sql: "sql",
    yml: "yaml", yaml: "yaml", xml: "xml", svg: "xml", sh: "shell", bash: "shell", toml: "ini", ini: "ini", go: "go", rs: "rust",
    java: "java", kt: "kotlin", php: "php", rb: "ruby", c: "c", h: "c", cpp: "cpp", cs: "csharp", swift: "swift", dart: "dart", vue: "html",
  };
  if (base === "dockerfile") return "dockerfile";
  return map[ext] ?? "plaintext";
}

/** Text that looks like a secret key or password. Used to warn before such text is saved or accepted into a file. */
const SECRET_PATTERNS: [string, RegExp][] = [
  ["an OpenAI or Anthropic key", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/],
  ["a GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/],
  ["an AWS key", /\bAKIA[0-9A-Z]{16}\b/],
  ["a Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["a Stripe secret key", /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}/],
  ["a Paystack secret key", /\bsk_(?:live|test)_[0-9a-f]{30,}/],
  ["a Slack token", /\bxox[baprs]-[0-9A-Za-z-]{10,}/],
  ["a private key", /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ["a Supabase service role key", /service_role[^\n]{0,40}eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
  ["an E2B key", /\be2b_[A-Za-z0-9]{20,}/],
];
export function secretsIn(text: string): string[] {
  return SECRET_PATTERNS.filter(([, re]) => re.test(text)).map(([what]) => what);
}

/** A file that can be kept as text (no NUL bytes in the start of it). */
export const looksLikeText = (bytes: Uint8Array) => !bytes.subarray(0, 8000).includes(0);

export const MAX_FILE_BYTES = 1_048_576;

// ---------- static preview ----------
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
/** Resolves a link in a page ("./style.css", "../app.js", "/img.png") against the page's own folder. */
export function resolvePath(fromFile: string, href: string): string | null {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return null; // another site, data:, a #fragment
  const clean = href.split(/[?#]/)[0];
  if (!clean) return null;
  const base = clean.startsWith("/") ? [] : fromFile.split("/").slice(0, -1);
  for (const part of clean.replace(/^\/+/, "").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!base.length) return null; base.pop(); } else base.push(part);
  }
  return base.join("/") || null;
}

/** The page the preview opens first: index.html at the root, then in public/, src/ or dist/, then any .html file. */
export function previewEntry(paths: string[]): string | null {
  for (const p of ["index.html", "public/index.html", "src/index.html", "dist/index.html"]) if (paths.includes(p)) return p;
  return paths.filter((p) => /\.html?$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length)[0] ?? null;
}

/** Whether the project needs a build step to run (npm scripts or Python), which the preview alone can't do. */
export function needsSandbox(paths: string[], files: Map<string, string>): string | null {
  const pkg = files.get("package.json");
  if (pkg) { try { const j = JSON.parse(pkg); if (j?.scripts?.dev || j?.scripts?.start || j?.scripts?.build) return "This project runs with npm scripts"; } catch { /* not JSON */ } }
  if (paths.some((p) => /\.py$/.test(p)) && !previewEntry(paths)) return "This is a Python project";
  return null;
}

/**
 * A static site as one HTML document for a sandboxed frame: the project's own stylesheets and scripts are put inline, and
 * links to other pages of the project tell the app which page to show next. Images and fonts from the project can't load
 * (the Workspace keeps text files only); files from other sites load as usual.
 */
export function buildPreview(entry: string, files: Map<string, string>): string {
  let html = files.get(entry) ?? "";
  html = html.replace(/<link\b[^>]*?rel=["']?stylesheet["']?[^>]*>/gi, (tag) => {
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    const path = href ? resolvePath(entry, href) : null;
    const css = path ? files.get(path) : undefined;
    return css === undefined ? tag : `<style data-from="${escapeAttr(path!)}">\n${css.replace(/<\/style/gi, "<\\/style")}\n</style>`;
  });
  html = html.replace(/<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, before: string, src: string, after: string) => {
    const path = resolvePath(entry, src);
    const js = path ? files.get(path) : undefined;
    if (js === undefined) return tag;
    const attrs = `${before}${after}`.replace(/\s+/g, " ").trim();
    return `<script${attrs ? ` ${attrs}` : ""} data-from="${escapeAttr(path!)}">\n${js.replace(/<\/script/gi, "<\\/script")}\n</script>`;
  });
  const bridge = `<script>(function(){document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var h=a.getAttribute('href')||'';if(/^(?:[a-z][a-z0-9+.-]*:|\\/\\/|#)/i.test(h))return;e.preventDefault();parent.postMessage({auroraPreview:'go',href:h},'*');});window.addEventListener('error',function(e){parent.postMessage({auroraPreview:'error',message:String(e.message||e)},'*');});['log','warn','error'].forEach(function(k){var o=console[k];console[k]=function(){try{parent.postMessage({auroraPreview:'console',level:k,message:[].map.call(arguments,function(x){try{return typeof x==='string'?x:JSON.stringify(x)}catch(_){return String(x)}}).join(' ')},'*')}catch(_){}o.apply(console,arguments)}});})();</script>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => `${h}${bridge}`) : `${bridge}${html}`;
}
