/**
 * Aurora Workspace context: what Aurora is shown with each question, how big it is, and how the project is indexed so only
 * the relevant files and parts of files are sent. Pure functions only.
 *
 * Limits come from aurora-ai-chat: up to three system notes of 80,000 characters each, the newest 30 turns, and earlier
 * turns shortened to 8,000 characters. The Workspace keeps under those, and counts about 4 characters a token.
 */

export const CONTEXT_MAX_TOKENS = 60_000;
export const WARN_AT = 0.8;
export const AUTO_COMPACT_AT = 0.9;
/** Characters for each system note (the server allows 80,000). */
export const NOTE_CHARS = 76_000;
/** The newest turns sent with each question. */
export const TURNS_SENT = 20;

export const tokensOf = (s: string) => Math.ceil(s.length / 4);
export const fmtTokens = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);

// ---------- the index ----------
export type Chunk = { path: string; start: number; end: number; text: string; terms: Map<string, number>; len: number };
export type Index = { chunks: Chunk[]; df: Map<string, number>; avgLen: number; files: number };

const STOP = new Set("the a an and or of to in is it for on with as by at be this that from are was if not you your we our can will i me my do does how what why when where which there here then than so but all any also into out up about".split(" "));
/** Words of code and prose: identifiers are split at camelCase and snake_case too ("useAuthToken" → use, auth, token). */
export function termsOf(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(/[A-Za-z_$][A-Za-z0-9_$]*|\d+/g) ?? []) {
    const low = raw.toLowerCase();
    if (low.length >= 2 && !STOP.has(low)) out.push(low);
    const parts = raw.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_$]+/).map((p) => p.toLowerCase()).filter((p) => p.length >= 2 && !STOP.has(p));
    if (parts.length > 1) out.push(...parts);
  }
  return out;
}

const CHUNK_LINES = 60;
/** Splits every text file into pieces of about 60 lines and counts their words. */
export function buildIndex(files: { path: string; content: string }[]): Index {
  const chunks: Chunk[] = [];
  for (const f of files) {
    const lines = f.content.split("\n");
    for (let s = 0; s < Math.max(lines.length, 1); s += CHUNK_LINES) {
      const text = lines.slice(s, s + CHUNK_LINES).join("\n");
      const words = [...termsOf(f.path), ...termsOf(text)];
      const terms = new Map<string, number>();
      for (const w of words) terms.set(w, (terms.get(w) ?? 0) + 1);
      chunks.push({ path: f.path, start: s + 1, end: Math.min(s + CHUNK_LINES, lines.length), text, terms, len: words.length || 1 });
    }
  }
  const df = new Map<string, number>();
  for (const c of chunks) for (const t of c.terms.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLen = chunks.reduce((n, c) => n + c.len, 0) / (chunks.length || 1);
  return { chunks, df, avgLen, files: files.length };
}

/** The pieces that best match a question (BM25), best first, with a boost when the question names the file. */
export function retrieve(index: Index, question: string, k = 12): (Chunk & { score: number })[] {
  const q = [...new Set(termsOf(question))];
  if (!q.length || !index.chunks.length) return [];
  const N = index.chunks.length, k1 = 1.2, b = 0.75;
  const lowQ = question.toLowerCase();
  const scored = index.chunks.map((c) => {
    let score = 0;
    for (const t of q) {
      const f = c.terms.get(t); if (!f) continue;
      const n = index.df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.len / index.avgLen));
    }
    const base = c.path.split("/").pop()!.toLowerCase();
    if (lowQ.includes(base) || lowQ.includes(c.path.toLowerCase())) score += 6;
    return { ...c, score };
  }).filter((c) => c.score > 0.5);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}

/** @mentions in a message: "@src/app.ts" or "@app.ts" (matched to the project's files). */
export function mentionsIn(text: string, paths: string[]): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:^|\s)@([\w./-]+[\w/-])/g)) {
    const want = m[1];
    const exact = paths.find((p) => p === want);
    const byName = exact ?? paths.find((p) => p.endsWith(`/${want}`) || p === want) ?? paths.find((p) => (p.split("/").pop() ?? "") === want);
    if (byName) out.add(byName);
    else { const dir = paths.filter((p) => p.startsWith(`${want.replace(/\/$/, "")}/`)); dir.slice(0, 20).forEach((p) => out.add(p)); }
  }
  return [...out];
}

export type Piece = { path: string; text: string; lines?: string; why: "pinned" | "mentioned" | "read" | "relevant" | "changed" };
/**
 * What goes in the context note: whole files that are pinned, mentioned, read in this task or changed, then the best
 * matching pieces of other files, until the note is full. Returns the note and what Aurora was shown.
 */
export function buildContext(o: {
  files: Map<string, string>; pinned: string[]; mentioned: string[]; read: string[]; changed: string[]; question: string; index: Index | null; budget?: number;
}): { note: string; shown: Piece[]; left: string[] } {
  const budget = o.budget ?? NOTE_CHARS;
  const shown: Piece[] = [], left: string[] = [];
  let used = 0;
  const whole = new Set<string>();
  const add = (path: string, why: Piece["why"]) => {
    if (whole.has(path)) return;
    const text = o.files.get(path);
    if (text === undefined) return;
    if (used + text.length + 80 > budget) { left.push(path); return; }
    whole.add(path); shown.push({ path, text, why }); used += text.length + path.length + 20;
  };
  o.mentioned.forEach((p) => add(p, "mentioned"));
  o.pinned.forEach((p) => add(p, "pinned"));
  o.read.forEach((p) => add(p, "read"));
  o.changed.forEach((p) => add(p, "changed"));
  if (o.index) {
    for (const c of retrieve(o.index, o.question, 16)) {
      if (whole.has(c.path) || c.path === "AURORA.md") continue;
      if (used + c.text.length + 80 > budget) break;
      shown.push({ path: c.path, text: c.text, lines: `${c.start}-${c.end}`, why: "relevant" }); used += c.text.length + 40;
    }
  }
  const note = shown.length
    ? `PROJECT FILES FOR THIS QUESTION (whole files unless lines are given; ask with read_file for anything else)\n${shown.map((p) => `\n--- ${p.path}${p.lines ? ` (lines ${p.lines})` : ""} ---\n${p.text}`).join("\n")}${left.length ? `\n\n(Left out to stay within the size limit: ${left.join(", ")}. Ask with read_file if you need them.)` : ""}`
    : "";
  return { note, shown, left };
}

/** What Aurora read for an answer, for the "Aurora read" line under it: "app.ts, util.ts (lines 1-60)". */
export const readLine = (shown: Piece[]) => shown.map((p) => `${p.path}${p.lines ? ` (lines ${p.lines})` : ""}`);

// ---------- compacting ----------
export const COMPACT_PROMPT = (summary: string, convo: string) => `Summarise this coding conversation so it can continue without the full history. Keep, as short bullet points under these headings:
## Goals
## Decisions made
## Files created or changed (path: what and why)
## Open tasks and next steps
## Facts to remember (stack, commands, names; never secret values)
Leave out greetings and anything finished that no longer matters. Under 900 words. Output only the summary.

${summary ? `EARLIER SUMMARY\n${summary}\n\n` : ""}CONVERSATION\n${convo}`;
