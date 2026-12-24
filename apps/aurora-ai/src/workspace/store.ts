import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Mode } from "./permissions";
import type { PlanItem, ToolName } from "./tools";

/**
 * Where Aurora Workspace keeps projects: in Supabase (tables ai_ws_*, each person's own rows by row level security), or,
 * until those tables exist on the server, on this device (localStorage), so the Workspace still works. The app says which.
 */
export type Project = { id: string; name: string; description: string; permission_mode: Mode; settings: Record<string, unknown>; created_at: string; updated_at: string };
export type WsFile = { path: string; kind: "file" | "folder"; content: string; updated_at: string };
export type RunStatus = "waiting" | "running" | "done" | "error" | "denied" | "review" | "applied" | "later" | "skipped";
export type ToolRun = {
  id: string; name: ToolName; attrs: Record<string, string>; summary: string; body?: string; status: RunStatus; result?: string;
  /** a file this step wrote: its line counts and a short diff (+/- lines) for the card */
  file?: { path: string; added: number; removed: number; lines: number; created: boolean; deleted: boolean; diff: string };
  /** code Aurora put in her reply instead of a tool call, written to this file by the Workspace */
  intercepted?: boolean;
  /** the sandbox's preview address, from start_preview */
  preview?: string;
};
export type WsMsg = {
  id: string; role: "user" | "assistant"; content: string; at: string;
  /** a "carry on" turn the app sends between tool rounds; not shown */
  hidden?: boolean;
  tools?: ToolRun[]; read?: string[]; plan?: PlanItem[]; error?: string; model?: string;
  /** summarised into the chat's summary and no longer sent to Aurora */
  compacted?: boolean;
  /** a note from the app itself (compacted, stopped…) */
  note?: boolean;
  /** 3.8: Aurora's answer in Plan mode (nothing changed; "Build it" carries it out) */
  planned?: boolean;
};
export type Chat = { id: string; project_id: string; title: string; messages: WsMsg[]; summary: string; pinned: string[]; updated_at: string };
export type LogRow = { id: string | number; tool: string; summary: string; decision: "allowed" | "denied" | "always" | "auto" | "rule"; mode: Mode; created_at: string };
export type Activity = { id: string | number; kind: string; detail: string; created_at: string };

type Where = "unknown" | "cloud" | "device";
let where: Where = "unknown";
const subs = new Set<() => void>();
const setWhere = (w: Where) => { if (where !== w) { where = w; subs.forEach((f) => f()); } };
/** "cloud" once the server's tables answered, "device" when they don't exist yet. */
export const useStorageWhere = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => where);

// The generated types don't know these tables yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any; rpc: (fn: string, a?: Record<string, unknown>) => Promise<{ data: any; error: { message: string; code?: string } | null }> };
const missing = (e: { message?: string; code?: string } | null) => !!e && (e.code === "PGRST205" || e.code === "42P01" || /could not find the table|does not exist|schema cache/i.test(e.message ?? ""));
const fail = (e: { message?: string } | null, what: string): never => { throw new Error(e?.message ? `${what}: ${e.message}` : what); };
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

// ---------- this device ----------
type Local = { projects: Project[]; files: Record<string, WsFile[]>; chats: Record<string, Chat[]>; rules: Record<string, string[]>; log: Record<string, LogRow[]>; activity: Record<string, Activity[]> };
const LKEY = "aurora_ws_v1";
const loadLocal = (): Local => { try { return { projects: [], files: {}, chats: {}, rules: {}, log: {}, activity: {}, ...JSON.parse(localStorage.getItem(LKEY) || "{}") }; } catch { return { projects: [], files: {}, chats: {}, rules: {}, log: {}, activity: {} }; } };
const saveLocal = (l: Local) => {
  try { localStorage.setItem(LKEY, JSON.stringify(l)); }
  catch { throw new Error("This device is out of room for Workspace files. Delete a project or some large files."); }
};
const local = <T>(f: (l: Local) => T): T => { const l = loadLocal(); const out = f(l); saveLocal(l); return out; };

/** Finds out once whether the server's tables are there. */
async function ready(): Promise<Where> {
  if (where !== "unknown") return where;
  const { error } = await db.from("ai_ws_projects").select("id").limit(1);
  if (missing(error)) setWhere("device");
  else if (error) fail(error, "Couldn't open the Workspace");
  else setWhere("cloud");
  return where;
}

// ---------- projects ----------
const PCOLS = "id, name, description, permission_mode, settings, created_at, updated_at";
export async function listProjects(): Promise<Project[]> {
  if (await ready() === "device") return loadLocal().projects.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const { data, error } = await db.from("ai_ws_projects").select(PCOLS).order("updated_at", { ascending: false });
  if (error) fail(error, "Couldn't load your projects");
  return data as Project[];
}
export async function createProject(name: string, description = ""): Promise<Project> {
  if (await ready() === "device") return local((l) => {
    if (l.projects.length >= 50) throw new Error("You can keep up to 50 workspace projects. Delete one to make another.");
    const p: Project = { id: uid(), name, description, permission_mode: "safe", settings: {}, created_at: now(), updated_at: now() };
    l.projects.push(p); return p;
  });
  const { data, error } = await db.from("ai_ws_projects").insert({ name, description }).select(PCOLS).single();
  if (error) fail(error, "Couldn't make the project");
  return data as Project;
}
export async function updateProject(id: string, patch: Partial<Pick<Project, "name" | "description" | "permission_mode" | "settings">>): Promise<void> {
  if (await ready() === "device") { local((l) => { const p = l.projects.find((x) => x.id === id); if (p) Object.assign(p, patch, { updated_at: now() }); }); return; }
  const { error } = await db.from("ai_ws_projects").update(patch).eq("id", id);
  if (error) fail(error, "Couldn't save the project");
}
export async function deleteProject(id: string): Promise<void> {
  if (await ready() === "device") { local((l) => { l.projects = l.projects.filter((p) => p.id !== id); delete l.files[id]; delete l.chats[id]; delete l.rules[id]; delete l.log[id]; delete l.activity[id]; }); return; }
  const { error } = await db.from("ai_ws_projects").delete().eq("id", id);
  if (error) fail(error, "Couldn't delete the project");
}

// ---------- files ----------
export async function listFiles(pid: string): Promise<WsFile[]> {
  if (await ready() === "device") return loadLocal().files[pid] ?? [];
  const out: WsFile[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("ai_ws_files").select("path, kind, content, updated_at").eq("project_id", pid).order("path").range(from, from + 499);
    if (error) fail(error, "Couldn't load the files");
    out.push(...(data as WsFile[]));
    if ((data as unknown[]).length < 500) break;
  }
  return out;
}
/** Saves files (new or changed) in one go. */
export async function saveFiles(pid: string, files: { path: string; content: string; kind?: "file" | "folder" }[]): Promise<void> {
  if (!files.length) return;
  if (await ready() === "device") {
    local((l) => {
      const list = l.files[pid] ?? (l.files[pid] = []);
      for (const f of files) {
        const at = list.find((x) => x.path === f.path);
        if (at) { at.content = f.content; at.updated_at = now(); }
        else { if (list.length >= 2000) throw new Error("A workspace project can hold up to 2,000 files and folders."); list.push({ path: f.path, kind: f.kind ?? "file", content: f.content, updated_at: now() }); }
      }
      const p = l.projects.find((x) => x.id === pid); if (p) p.updated_at = now();
    });
    return;
  }
  for (let i = 0; i < files.length; i += 50) {
    const rows = files.slice(i, i + 50).map((f) => ({ project_id: pid, path: f.path, content: f.content, kind: f.kind ?? "file" }));
    const { error } = await db.from("ai_ws_files").upsert(rows, { onConflict: "project_id,path" });
    if (error) fail(error, "Couldn't save");
  }
}
/** Renames a file or folder (and everything in it). */
export async function movePath(pid: string, from: string, to: string): Promise<void> {
  if (await ready() === "device") {
    local((l) => {
      const list = l.files[pid] ?? [];
      if (list.some((f) => f.path === to || f.path.startsWith(`${to}/`))) throw new Error(`Something is already called ${to}.`);
      for (const f of list) if (f.path === from || f.path.startsWith(`${from}/`)) f.path = to + f.path.slice(from.length);
    });
    return;
  }
  const { error } = await db.rpc("ai_ws_move", { p_project: pid, p_from: from, p_to: to });
  if (error) fail(error, "Couldn't rename it");
}
/** Deletes a file or folder (and everything in it). */
export async function removePath(pid: string, path: string): Promise<void> {
  if (await ready() === "device") { local((l) => { l.files[pid] = (l.files[pid] ?? []).filter((f) => f.path !== path && !f.path.startsWith(`${path}/`)); }); return; }
  const { error } = await db.rpc("ai_ws_remove", { p_project: pid, p_path: path });
  if (error) fail(error, "Couldn't delete it");
}

// ---------- chats ----------
export async function listChats(pid: string): Promise<Chat[]> {
  if (await ready() === "device") return (loadLocal().chats[pid] ?? []).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const { data, error } = await db.from("ai_ws_chats").select("id, project_id, title, messages, summary, pinned, updated_at").eq("project_id", pid).order("updated_at", { ascending: false }).limit(100);
  if (error) fail(error, "Couldn't load the chats");
  return data as Chat[];
}
/** Tool bodies (whole files) are kept short in the saved chat: the files themselves hold the content. */
const slim = (c: Chat): Chat => ({ ...c, messages: c.messages.slice(-300).map((m) => ({ ...m, tools: m.tools?.map((t) => ({ ...t, body: t.body && t.body.length > 2000 ? `${t.body.slice(0, 2000)}\n…` : t.body, result: t.result && t.result.length > 2000 ? `${t.result.slice(0, 2000)}\n…` : t.result })) })) });
export async function saveChat(c: Chat): Promise<void> {
  const s = slim(c);
  if (await ready() === "device") { local((l) => { const list = l.chats[c.project_id] ?? (l.chats[c.project_id] = []); const i = list.findIndex((x) => x.id === c.id); const row = { ...s, updated_at: now() }; if (i >= 0) list[i] = row; else list.push(row); }); return; }
  const { error } = await db.from("ai_ws_chats").upsert({ id: s.id, project_id: s.project_id, title: s.title.slice(0, 120) || "New chat", messages: s.messages, summary: s.summary.slice(0, 40000), pinned: s.pinned.slice(0, 50) });
  if (error) fail(error, "Couldn't save the chat");
}
export async function deleteChat(pid: string, id: string): Promise<void> {
  if (await ready() === "device") { local((l) => { l.chats[pid] = (l.chats[pid] ?? []).filter((c) => c.id !== id); }); return; }
  const { error } = await db.from("ai_ws_chats").delete().eq("id", id);
  if (error) fail(error, "Couldn't delete the chat");
}

// ---------- permissions and activity ----------
export async function listRules(pid: string): Promise<string[]> {
  if (await ready() === "device") return loadLocal().rules[pid] ?? [];
  const { data, error } = await db.from("ai_ws_rules").select("tool").eq("project_id", pid);
  if (error) fail(error, "Couldn't load the permissions");
  return (data as { tool: string }[]).map((r) => r.tool);
}
export async function addRule(pid: string, tool: string): Promise<void> {
  if (await ready() === "device") { local((l) => { const r = l.rules[pid] ?? (l.rules[pid] = []); if (!r.includes(tool)) r.push(tool); }); return; }
  const { error } = await db.from("ai_ws_rules").upsert({ project_id: pid, tool }, { onConflict: "project_id,tool", ignoreDuplicates: true });
  if (error) fail(error, "Couldn't save that permission");
}
export async function removeRule(pid: string, tool: string): Promise<void> {
  if (await ready() === "device") { local((l) => { l.rules[pid] = (l.rules[pid] ?? []).filter((t) => t !== tool); }); return; }
  const { error } = await db.from("ai_ws_rules").delete().eq("project_id", pid).eq("tool", tool);
  if (error) fail(error, "Couldn't remove that permission");
}
export async function logPermission(pid: string, row: Omit<LogRow, "id" | "created_at">): Promise<void> {
  const r = { ...row, summary: row.summary.slice(0, 500) };
  try {
    if (await ready() === "device") { local((l) => { const list = l.log[pid] ?? (l.log[pid] = []); list.unshift({ ...r, id: uid(), created_at: now() }); list.length = Math.min(list.length, 300); }); return; }
    await db.from("ai_ws_permission_log").insert({ project_id: pid, ...r });
  } catch { /* the history is best effort: never block a step for it */ }
}
export async function listPermissionLog(pid: string): Promise<LogRow[]> {
  if (await ready() === "device") return loadLocal().log[pid] ?? [];
  const { data, error } = await db.from("ai_ws_permission_log").select("id, tool, summary, decision, mode, created_at").eq("project_id", pid).order("created_at", { ascending: false }).limit(200);
  if (error) fail(error, "Couldn't load the history");
  return data as LogRow[];
}
export async function logActivity(pid: string, kind: string, detail: string): Promise<void> {
  try {
    if (await ready() === "device") { local((l) => { const list = l.activity[pid] ?? (l.activity[pid] = []); list.unshift({ id: uid(), kind, detail: detail.slice(0, 1000), created_at: now() }); list.length = Math.min(list.length, 300); }); return; }
    await db.from("ai_ws_activity").insert({ project_id: pid, kind, detail: detail.slice(0, 1000) });
  } catch { /* best effort */ }
}
export async function listActivity(pid: string): Promise<Activity[]> {
  if (await ready() === "device") return loadLocal().activity[pid] ?? [];
  const { data, error } = await db.from("ai_ws_activity").select("id, kind, detail, created_at").eq("project_id", pid).order("created_at", { ascending: false }).limit(200);
  if (error) fail(error, "Couldn't load the activity");
  return data as Activity[];
}

// ---------- changes waiting for review (kept on this device) ----------
/** A change Aurora proposed: the file as it was (null: it didn't exist) and as she'd have it (null: deleted). */
export type Pending = { original: string | null; proposed: string | null; at: string; by: "aurora" };
const PKEY = (pid: string) => `aurora_ws_pending:${pid}`;
export const loadPending = (pid: string): Record<string, Pending> => { try { return JSON.parse(localStorage.getItem(PKEY(pid)) || "{}"); } catch { return {}; } };
export const savePending = (pid: string, p: Record<string, Pending>) => { try { if (Object.keys(p).length) localStorage.setItem(PKEY(pid), JSON.stringify(p)); else localStorage.removeItem(PKEY(pid)); } catch { /* full */ } };

/** The starting AURORA.md of a new project. */
export const AURORA_MD = (name: string) => `# ${name}

Aurora reads this file first in every session. Keep it short and up to date.

## Stack
- (languages, frameworks, hosting)

## Rules
- (how code should be written in this project)

## Keys and secrets
- Names only, never values. Example: \`SUPABASE_URL\` is set in the hosting dashboard.

## Deployment
- (where it runs and how it is deployed)
`;
