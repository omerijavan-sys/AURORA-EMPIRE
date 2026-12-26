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
let previewRoot = ""; // while buildPreview runs: the folder of the project being previewed, where "/x" addresses start
export function resolvePath(fromFile: string, href: string, root = previewRoot): string | null {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return null; // another site, data:, a #fragment
  const clean = href.split(/[?#]/)[0];
  if (!clean) return null;
  const base = clean.startsWith("/") ? (root ? root.split("/") : []) : fromFile.split("/").slice(0, -1);
  for (const part of clean.replace(/^\/+/, "").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") { if (!base.length) return null; base.pop(); } else base.push(part);
  }
  return base.join("/") || null;
}

/**
 * The page the preview opens first. With `near` (a file Aurora just wrote, like vibetok/js/app.js, or a folder), the
 * project that file belongs to: index.html in its folder or the nearest folder above it (or in its public/, src/ or
 * dist/), then any page there. Otherwise index.html at the root, then in public/, src/ or dist/, then any .html file.
 */
export function previewEntry(paths: string[], near?: string | null): string | null {
  if (near) {
    const parts = near.replace(/\/+$/, "").split("/");
    if (!/\.[^/]+$/.test(parts[parts.length - 1] ?? "") || paths.includes(near.replace(/\/+$/, "") + "/index.html")) parts.push("x"); // a folder
    for (let i = parts.length - 1; i >= 1; i--) {
      const dir = parts.slice(0, i).join("/");
      for (const p of ["index.html", "public/index.html", "src/index.html", "dist/index.html"]) if (paths.includes(`${dir}/${p}`)) return `${dir}/${p}`;
      const page = paths.filter((p) => p.startsWith(`${dir}/`) && /\.html?$/i.test(p) && !p.slice(dir.length + 1).includes("/")).sort()[0];
      if (page) return page;
    }
  }
  for (const p of ["index.html", "public/index.html", "src/index.html", "dist/index.html"]) if (paths.includes(p)) return p;
  return paths.filter((p) => /\.html?$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length)[0] ?? null;
}

/** Whether the project needs a build step to run (npm scripts or Python), which the preview alone can't do. */
export function needsSandbox(paths: string[], files: Map<string, string>, entry?: string | null): string | null {
  // the package.json of the project the page belongs to (its folder or the nearest above it), else the root's
  const dirs = (entry ?? "").split("/").slice(0, -1);
  let pkg: string | undefined;
  for (let i = dirs.length; i >= 0 && pkg === undefined; i--) pkg = files.get(dirs.slice(0, i).concat("package.json").join("/"));
  if (pkg) { try { const j = JSON.parse(pkg); if (j?.scripts?.dev || j?.scripts?.start || j?.scripts?.build) return "This project runs with npm scripts"; } catch { /* not JSON */ } }
  if (paths.some((p) => /\.py$/.test(p)) && !previewEntry(paths)) return "This is a Python project";
  return null;
}

/**
 * A static site as one HTML document for a sandboxed frame: the project's own stylesheets and scripts are put inline, and
 * links to other pages of the project tell the app which page to show next. Images and fonts from the project can't load
 * (the Workspace keeps text files only); files from other sites load as usual.
 */
const b64 = (text: string) => { const bytes = new TextEncoder().encode(text); let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const dataUrl = (type: string, text: string) => `data:${type};base64,${b64(text)}`;

/** A stylesheet with its project @imports put inline (and its project SVGs as data addresses). */
function inlineCss(path: string, files: Map<string, string>, seen = new Set<string>()): string {
  seen.add(path);
  return (files.get(path) ?? "")
    .replace(/@import\s+(?:url\()?\s*["']([^"']+)["']\s*\)?\s*;/gi, (all, href: string) => {
      const p = resolvePath(path, href);
      return p && files.has(p) && !seen.has(p) ? inlineCss(p, files, seen) : all;
    })
    .replace(/url\(\s*["']?([^"')]+\.svg)["']?\s*\)/gi, (all, href: string) => { const p = resolvePath(path, href); const svg = p ? files.get(p) : undefined; return svg === undefined ? all : `url("${dataUrl("image/svg+xml", svg)}")`; });
}

/**
 * Page changes made from code (`location.href = "signup.html"`, `location.assign(…)`, `window.location = …`) can't be
 * caught once they start, so the preview's copy of the code sends them through `__auroraLoc`, which the preview's bridge
 * answers by opening that page of the project. Reading `location` is left alone, and so is a variable named location.
 */
const NAV_RE = /(^|[^\w$.])((?:window|self|top|parent|document|globalThis)\s*\.\s*)?location\s*(?:\.\s*href\s*=(?!=)|\.\s*(assign|replace)\s*\(|=(?!=))/g;
export function routeNav(code: string): string {
  return code.replace(NAV_RE, (all, pre: string, _owner: string | undefined, method: string | undefined, at: number, src: string) => {
    if (/\b(?:var|let|const)\s*$/.test(src.slice(Math.max(0, at - 12), at + pre.length))) return all;
    return `${pre}__auroraLoc.${method ? `${method}(` : "href="}`;
  });
}

/**
 * An ES module with its imports of other project files turned into data: addresses (each of those rewritten the same way),
 * so `import { x } from "./feed.js"` works inside the sandboxed preview, which has no server to load files from.
 * A file that imports itself back (a cycle) keeps that import as it is.
 */
const IMPORT_RE = /(\bimport\s*(?:[\w*${}\s,]+?\s*from\s*)?|\bexport\s*(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*|\bimport\s*\(\s*)(["'])([^"']+)\2/g;
export function moduleSource(path: string, files: Map<string, string>, chain: string[] = []): string {
  const code = routeNav(files.get(path) ?? "");
  return code.replace(IMPORT_RE, (all, lead: string, q: string, spec: string) => {
    if (!/^(\.{1,2}\/|\/)/.test(spec)) return all; // a package or a full address: left alone
    let p = resolvePath(path, spec);
    if (p && !files.has(p)) p = [`${p}.js`, `${p}.mjs`, `${p}/index.js`].find((x) => files.has(x)) ?? p;
    if (!p || !files.has(p) || chain.includes(p) || p === path) return all;
    if (/\.css$/i.test(p) || /\.json$/i.test(p)) {
      const asJs = /\.json$/i.test(p) ? `export default ${files.get(p)!.trim() || "null"};` : `const s=document.createElement("style");s.textContent=${JSON.stringify(inlineCss(p, files))};document.head.appendChild(s);export default s.textContent;`;
      return `${lead}${q}${dataUrl("text/javascript", asJs)}${q}`;
    }
    return `${lead}${q}${dataUrl("text/javascript", moduleSource(p, files, [...chain, path]))}${q}`;
  });
}

export function buildPreview(entry: string, files: Map<string, string>): string {
  const dir = entry.split("/").slice(0, -1);
  if (/^(public|src|dist)$/.test(dir[dir.length - 1] ?? "")) dir.pop();
  previewRoot = dir.join("/");
  try { return buildPreviewIn(entry, files); } finally { previewRoot = ""; }
}
function buildPreviewIn(entry: string, files: Map<string, string>): string {
  let html = files.get(entry) ?? "";
  html = html.replace(/<link\b[^>]*?rel=["']?stylesheet["']?[^>]*>/gi, (tag) => {
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    const path = href ? resolvePath(entry, href) : null;
    const css = path && files.has(path) ? inlineCss(path, files) : undefined;
    return css === undefined ? tag : `<style data-from="${escapeAttr(path!)}">\n${css.replace(/<\/style/gi, "<\\/style")}\n</style>`;
  });
  const late: string[] = [];
  html = html.replace(/<script\b([^>]*?)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, before: string, src: string, after: string) => {
    const path = resolvePath(entry, src);
    if (!path || !files.has(path)) return tag;
    const attrs = `${before}${after}`.replace(/\s+/g, " ").trim();
    const isModule = /\btype=["']?module["']?/i.test(attrs);
    const js = isModule ? moduleSource(path, files) : routeNav(files.get(path)!);
    // an inlined script runs where it stands, so a deferred one moves to the end of the page (where defer would run it)
    const deferred = !isModule && /\bdefer\b/i.test(attrs);
    const tagOut = `<script${attrs ? ` ${attrs.replace(/\s*\bdefer\b/i, "")}` : ""} data-from="${escapeAttr(path)}">\n${js.replace(/<\/script/gi, "<\\/script")}\n</script>`;
    if (deferred) { late.push(tagOut); return ""; }
    return tagOut;
  });
  if (late.length) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${late.join("\n")}\n</body>`) : `${html}\n${late.join("\n")}`;
  // inline module scripts can import project files too
  html = html.replace(/<script\b([^>]*\btype=["']?module["']?[^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs: string, code: string) => {
    if (/\b(src|data-from)=/i.test(attrs) || !code.trim()) return tag;
    const tmp = new Map(files); tmp.set(entry, code);
    return `<script${attrs}>${moduleSource(entry, tmp).replace(/<\/script/gi, "<\\/script")}</script>`;
  });
  // project SVG pictures
  html = html.replace(/(<img\b[^>]*?\bsrc=["'])([^"']+\.svg)(["'])/gi, (all, a: string, src: string, z: string) => { const p = resolvePath(entry, src); const svg = p ? files.get(p) : undefined; return svg === undefined ? all : `${a}${dataUrl("image/svg+xml", svg)}${z}`; });
  return guardPreview(html);
}

/**
 * Every preview frame (the Workspace's Preview and the Preview of code in chat and Aura Code) is a sandboxed srcdoc page,
 * and a srcdoc page resolves addresses against the app's own address: a "Get started" link to "#" or "/" would open
 * Aurora AI or the AURORA EMPIRE site inside the frame. guardPreview gives the page a base address of about:blank, so no
 * relative address can resolve to this site, and a bridge that sends console lines and errors to the app and turns
 * every way of changing page (a link, a #section link, a form, code that sets location) into a message asking the app for
 * that page ({auroraPreview: "go", href}); a #section link scrolls the page. An app that has no other pages ignores it.
 * The frame has no origin of its own (no allow-same-origin, so it can't reach Aurora AI), and in such a frame reading
 * localStorage, sessionStorage or document.cookie throws, which stopped apps that save a login or a setting at their
 * first line. The bridge gives those pages stand-ins kept in memory while the preview is open.
 */
export const PREVIEW_BRIDGE = `<base href="about:blank"><script>(function(){function mem(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){var ok=false;try{var s=window[n];s.setItem('__aurora','1');s.removeItem('__aurora');ok=true}catch(_){}if(!ok)try{Object.defineProperty(window,n,{value:mem(),configurable:true,enumerable:true})}catch(_){}});var c='';try{document.cookie}catch(_){try{Object.defineProperty(document,'cookie',{configurable:true,get:function(){return c},set:function(v){var kv=String(v).split(';')[0].trim(),k=kv.split('=')[0];c=(c?c.split('; ').filter(function(p){return p.split('=')[0]!==k}):[]).concat(kv).join('; ')}})}catch(_){}}})();(function(){var P=parent;function post(m){try{P.postMessage(m,'*')}catch(_){}}['log','warn','error'].forEach(function(k){var o=console[k];console[k]=function(){post({auroraPreview:'console',level:k,message:[].map.call(arguments,function(x){try{return typeof x==='string'?x:JSON.stringify(x)}catch(_){return String(x)}}).join(' ')});o.apply(console,arguments)}});window.addEventListener('error',function(e){post({auroraPreview:'error',message:String(e.message||e)})});function ext(h){return /^(?:https?:)?\\/\\//i.test(h)}function jump(h){var id='';try{id=decodeURIComponent(h.slice(1))}catch(_){id=h.slice(1)}var el=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);if(el)el.scrollIntoView({behavior:'smooth'});else if(!id||id==='top')window.scrollTo({top:0,behavior:'smooth'})}function go(h){h=h==null?'':String(h).trim();if(h.charAt(0)==='#'||h===''){jump(h);return}var hm=h.match(/^(?:\\.?\\/)?(?:index\\.html?)?(#[^#]+)$/i);if(hm){var hid='';try{hid=decodeURIComponent(hm[1].slice(1))}catch(_){}if(hid&&document.getElementById(hid)){jump(hm[1]);return}}if(ext(h)){location.href=/^\\/\\//.test(h)?'https:'+h:h;return}if(/^(?:javascript|mailto|tel|sms|data|blob):/i.test(h))return;post({auroraPreview:'go',href:h})}window.__auroraLoc={set href(v){go(v)},get href(){return location.href},assign:go,replace:go,reload:function(){location.reload()},toString:function(){return location.href}};document.addEventListener('click',function(e){if(e.defaultPrevented||e.button)return;var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var h=a.getAttribute('href')||'';if(ext(h)||/^(?:javascript|mailto|tel|sms|data|blob):/i.test(h))return;e.preventDefault();go(h)});function sent(f){var a=(f.getAttribute('action')||'').trim();if(a&&a.charAt(0)!=='#')go(a);else console.log('Form submitted. The preview has no server, so it goes nowhere.')}window.addEventListener('submit',function(e){var f=e.target;if(e.defaultPrevented||!f||ext(f.getAttribute('action')||''))return;e.preventDefault();sent(f)});var sub=HTMLFormElement.prototype.submit;HTMLFormElement.prototype.submit=function(){if(ext(this.getAttribute('action')||''))return sub.call(this);sent(this)}})();</script>`;
export function guardPreview(html: string): string {
  // inline scripts and onclick="…" attributes send page changes through the bridge
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (tag, attrs: string, code: string) => {
    if (/\bsrc=/i.test(attrs) || !code.trim()) return tag;
    if (/\btype=["']?(?!module\b|text\/javascript\b|application\/javascript\b)[\w/+-]+/i.test(attrs)) return tag; // JSON, templates and the like
    return `<script${attrs}>${routeNav(code)}</script>`;
  });
  html = html.replace(/(\son[a-z]+\s*=\s*)(["'])([\s\S]*?)\2/gi, (all, a: string, q: string, code: string) => `${a}${q}${routeNav(code)}${q}`);
  // //cdn.example.com/x.js: the base address has no scheme to borrow, so these say https
  html = html.replace(/(\s(?:src|href|action)\s*=\s*["'])\/\//gi, "$1https://");
  // the bridge goes first in <head> (or right after <html> or <!doctype>), so nothing on the page resolves before it
  for (const re of [/<head(?:\s[^>]*)?>/i, /<html(?:\s[^>]*)?>/i, /^\s*<!doctype[^>]*>/i]) if (re.test(html)) return html.replace(re, (h) => `${h}${PREVIEW_BRIDGE}`);
  return `${PREVIEW_BRIDGE}${html}`;
}
