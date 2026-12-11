/**
 * Aura Code's GitHub connector. Talks to the GitHub REST API straight from the browser with the person's own
 * fine-grained token, which stays on this device (localStorage) and is only ever sent to api.github.com.
 */
const API = "https://api.github.com";
const TOKEN_KEY = "aura_code_github_token";

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
export const setToken = (t: string) => { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* private browsing */ } };

export class GitHubError extends Error { status: number; constructor(m: string, status: number) { super(m); this.status = status; } }

async function gh<T = unknown>(path: string, init: RequestInit = {}, token = getToken()): Promise<T> {
  if (!token) throw new GitHubError("Connect GitHub first.", 401);
  const r = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    ...init,
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  if (r.status === 204) return undefined as T;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const why = (j as { message?: string }).message || `GitHub said ${r.status}`;
    throw new GitHubError(r.status === 401 ? "GitHub didn't accept that token. Connect again." : r.status === 403 && /permission|not accessible/i.test(why) ? `Your token can't do that: ${why}. Give it the permissions listed in Aura Code.` : why, r.status);
  }
  return j as T;
}

export type Me = { login: string; name: string | null; avatar_url: string };
export type Repo = { full_name: string; name: string; private: boolean; default_branch: string; pushed_at: string; html_url: string; permissions?: { push?: boolean }; has_pages?: boolean; description: string | null };
export type TreeItem = { path: string; type: "blob" | "tree"; size?: number; sha: string };
export type Workflow = { id: number; name: string; path: string; state: string };
export type Run = { id: number; name: string; status: string; conclusion: string | null; html_url: string; head_branch: string; created_at: string; event: string };

export const me = (token?: string) => gh<Me>("/user", {}, token);
export const repos = () => gh<Repo[]>("/user/repos?sort=pushed&per_page=100&affiliation=owner,collaborator,organization_member");
export const repo = (full: string) => gh<Repo>(`/repos/${full}`);
export const branches = async (full: string) => (await gh<{ name: string }[]>(`/repos/${full}/branches?per_page=100`)).map((b) => b.name);
export const createRepo = (name: string, priv: boolean, description = "") =>
  gh<Repo>("/user/repos", { method: "POST", body: JSON.stringify({ name, private: priv, description, auto_init: true }) });

const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

/** Every file in the branch (GitHub cuts very large trees short; `truncated` says so). */
export async function tree(full: string, branch: string): Promise<{ items: TreeItem[]; truncated: boolean }> {
  const t = await gh<{ tree: TreeItem[]; truncated: boolean }>(`/repos/${full}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  return { items: t.tree.filter((i) => i.type === "blob"), truncated: t.truncated };
}

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
/** A text file's contents, or null when it's binary or too big to edit here (over 1 MB). */
export async function readFile(full: string, path: string, ref: string): Promise<string | null> {
  try {
    const f = await gh<{ content?: string; encoding?: string; size: number }>(`/repos/${full}/contents/${enc(path)}?ref=${encodeURIComponent(ref)}`);
    if (!f.content || f.encoding !== "base64" || f.size > 1_000_000) return null;
    const text = decode(f.content);
    return /\u0000/.test(text) ? null : text;
  } catch (e) { if (e instanceof GitHubError && e.status === 404) return null; throw e; }
}

export type Change = { path: string; content: string | null }; // null deletes the file

/** One commit with all the changes, pushed to `branch` (made from `from` first if it doesn't exist yet). */
export async function commitAndPush(full: string, branch: string, from: string, changes: Change[], message: string): Promise<{ sha: string; url: string }> {
  let head: { object: { sha: string } };
  try { head = await gh(`/repos/${full}/git/ref/heads/${enc(branch)}`); }
  catch (e) {
    if (!(e instanceof GitHubError && e.status === 404)) throw e;
    const base = await gh<{ object: { sha: string } }>(`/repos/${full}/git/ref/heads/${enc(from)}`);
    head = await gh(`/repos/${full}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: base.object.sha }) });
  }
  const parent = await gh<{ sha: string; tree: { sha: string } }>(`/repos/${full}/git/commits/${head.object.sha}`);
  const items = await Promise.all(changes.map(async (c) => {
    if (c.content === null) return { path: c.path, mode: "100644", type: "blob", sha: null };
    const blob = await gh<{ sha: string }>(`/repos/${full}/git/blobs`, { method: "POST", body: JSON.stringify({ content: c.content, encoding: "utf-8" }) });
    return { path: c.path, mode: "100644", type: "blob", sha: blob.sha };
  }));
  const t = await gh<{ sha: string }>(`/repos/${full}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: parent.tree.sha, tree: items }) });
  const commit = await gh<{ sha: string; html_url: string }>(`/repos/${full}/git/commits`, { method: "POST", body: JSON.stringify({ message, tree: t.sha, parents: [parent.sha] }) });
  await gh(`/repos/${full}/git/refs/heads/${enc(branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  return { sha: commit.sha, url: `https://github.com/${full}/commit/${commit.sha}` };
}

export type PR = { number: number; html_url: string; title: string; mergeable: boolean | null; state: string; merged: boolean };
export async function openPR(full: string, head: string, base: string, title: string, body: string): Promise<PR> {
  const open = await gh<PR[]>(`/repos/${full}/pulls?state=open&head=${encodeURIComponent(`${full.split("/")[0]}:${head}`)}&base=${encodeURIComponent(base)}`);
  if (open[0]) return open[0];
  return gh<PR>(`/repos/${full}/pulls`, { method: "POST", body: JSON.stringify({ title, head, base, body }) });
}
export const mergePR = (full: string, n: number, method: "squash" | "merge" = "squash") =>
  gh<{ merged: boolean; sha: string; message: string }>(`/repos/${full}/pulls/${n}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: method }) });

export const workflows = async (full: string) => (await gh<{ workflows: Workflow[] }>(`/repos/${full}/actions/workflows?per_page=100`)).workflows.filter((w) => w.state === "active");
/** Whether a workflow can be started by hand (it has a workflow_dispatch trigger). */
export async function dispatchable(full: string, w: Workflow, ref: string): Promise<boolean> {
  const src = await readFile(full, w.path, ref).catch(() => null);
  return !!src && /workflow_dispatch/.test(src);
}
export const runWorkflow = (full: string, id: number, ref: string) =>
  gh(`/repos/${full}/actions/workflows/${id}/dispatches`, { method: "POST", body: JSON.stringify({ ref }) });
export const runs = async (full: string, branch?: string) =>
  (await gh<{ workflow_runs: Run[] }>(`/repos/${full}/actions/runs?per_page=8${branch ? `&branch=${encodeURIComponent(branch)}` : ""}`)).workflow_runs;

/** Where a commit was deployed (Vercel, Netlify and GitHub Pages report deployments with their address). */
export async function deploymentsFor(full: string, sha: string): Promise<{ environment: string; state: string; url: string | null }[]> {
  const deps = await gh<{ id: number; environment: string }[]>(`/repos/${full}/deployments?sha=${sha}&per_page=10`);
  return Promise.all(deps.map(async (d) => {
    const st = await gh<{ state: string; environment_url?: string; target_url?: string }[]>(`/repos/${full}/deployments/${d.id}/statuses?per_page=1`).catch(() => []);
    return { environment: d.environment, state: st[0]?.state ?? "pending", url: st[0]?.environment_url || st[0]?.target_url || null };
  }));
}
export async function pagesUrl(full: string): Promise<string | null> {
  try { return (await gh<{ html_url: string }>(`/repos/${full}/pages`)).html_url; } catch { return null; }
}
/** Turns on GitHub Pages from the root of a branch, for repositories that have no other host. */
export const enablePages = (full: string, branch: string) =>
  gh<{ html_url: string }>(`/repos/${full}/pages`, { method: "POST", body: JSON.stringify({ source: { branch, path: "/" } }) });
