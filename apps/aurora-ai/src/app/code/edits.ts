/** How Aura Code reads Aurora's answers: whole-file edits, deletions and requests to read more files. */
export type Edit = { path: string; content: string | null };

const FILE = /<aura_file\s+path="([^"]+)"\s*>\n?([\s\S]*?)<\/aura_file>/g;
const DEL = /<aura_delete\s+path="([^"]+)"\s*\/?>(?:<\/aura_delete>)?/g;
const READ = /<aura_read\s+path="([^"]+)"\s*\/?>(?:<\/aura_read>)?/g;
const COMMIT = /<aura_commit>([\s\S]*?)<\/aura_commit>/;

/** A path that is safe to write: relative, no "..", no .git internals. */
export const safePath = (p: string) => {
  const t = p.trim().replace(/^\.?\//, "");
  return t && !t.startsWith("/") && !t.split("/").some((s) => s === ".." || s === "" || s === ".git") && t.length < 300 ? t : null;
};

/** Models sometimes wrap a file's content in a ``` fence inside the block; take it off. */
const unfence = (s: string) => {
  const m = s.match(/^\s*```[\w.+-]*\n([\s\S]*?)\n```\s*$/);
  return m ? m[1] + "\n" : s;
};

export function parseAnswer(text: string): { edits: Edit[]; reads: string[]; commit: string; prose: string } {
  const edits: Edit[] = [];
  for (const m of text.matchAll(FILE)) { const p = safePath(m[1]); if (p) edits.push({ path: p, content: unfence(m[2]) }); }
  for (const m of text.matchAll(DEL)) { const p = safePath(m[1]); if (p) edits.push({ path: p, content: null }); }
  const reads = [...text.matchAll(READ)].map((m) => safePath(m[1])).filter((p): p is string => !!p);
  const commit = (text.match(COMMIT)?.[1] ?? "").trim().slice(0, 300);
  return { edits, reads, commit, prose: stripBlocks(text) };
}

/** The answer without its blocks (and without a half-streamed block), for showing as text. */
export const stripBlocks = (text: string) =>
  text.replace(FILE, "").replace(DEL, "").replace(READ, "").replace(COMMIT, "").replace(/<aura_(file|commit)[\s\S]*$/, "").replace(/\n{3,}/g, "\n\n").trim();

export type DiffLine = { kind: "same" | "add" | "del"; text: string };
/** A line diff (longest common subsequence). Very large files fall back to "all removed, all added". */
export function diffLines(a: string, b: string): DiffLine[] {
  const x = a.split("\n"), y = b.split("\n");
  if (x.length * y.length > 4_000_000) return [...x.map((t) => ({ kind: "del" as const, text: t })), ...y.map((t) => ({ kind: "add" as const, text: t }))];
  const n = x.length, m = y.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push({ kind: "same", text: x[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ kind: "del", text: x[i++] });
    else out.push({ kind: "add", text: y[j++] });
  }
  while (i < n) out.push({ kind: "del", text: x[i++] });
  while (j < m) out.push({ kind: "add", text: y[j++] });
  return out;
}
export const diffStats = (d: DiffLine[]) => ({ add: d.filter((l) => l.kind === "add").length, del: d.filter((l) => l.kind === "del").length });

export const SYSTEM = (repoName: string, branch: string, files: string[], context: { path: string; content: string }[], pending: string[]) => `You are Aurora in Aura Code, a coding assistant working on the GitHub repository ${repoName} (branch ${branch}). You can read and change its files. The person reviews every change before it is committed and pushed.

How to work:
- To change or create a file, output its COMPLETE new content in one block, exactly like this (no other wrapping):
<aura_file path="path/from/repo/root.ext">
...the whole file...
</aura_file>
- To delete a file: <aura_delete path="path/to/file"/>
- If you need to see a file you don't have below, ask for it and stop: <aura_read path="path/to/file"/> (up to 5 at a time). Don't guess at the contents of files you haven't seen.
- When you change files, also suggest a short commit message: <aura_commit>Fix the login button on small screens</aura_commit>
- Outside the blocks, explain briefly what you changed and why, and anything the person must do (secrets, settings, commands). Keep code style consistent with the repository.
- Never put passwords, tokens or keys into files.

Files in the repository (${files.length}${files.length > 600 ? ", first 600 shown" : ""}):
${files.slice(0, 600).join("\n")}
${pending.length ? `\nFiles already changed in this session (not yet committed): ${pending.join(", ")}\n` : ""}
${context.map((f) => `\n--- ${f.path} ---\n${f.content}`).join("\n")}`;
