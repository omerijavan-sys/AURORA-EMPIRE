// The local project library: every sandbox lives in this browser's localStorage, one key per project plus an index.

import type { Project } from "./types.ts";

const INDEX = "codeforge:index:v1";
const KEY = (id: string) => `codeforge:project:${id}`;
const LAST = "codeforge:last";

export interface ProjectMeta {
  id: string;
  title: string;
  runtime: Project["runtime"];
  template: string;
  files: number;
  bytes: number;
  updatedAt: number;
}

export function newProjectId(): string {
  return `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function readIndex(): ProjectMeta[] {
  try {
    const raw = JSON.parse(localStorage.getItem(INDEX) ?? "[]") as ProjectMeta[];
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function listProjects(): ProjectMeta[] {
  return readIndex().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function loadProject(id: string): Project | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY(id)) ?? "null") as Project | null;
    return p && Array.isArray(p.files) ? p : null;
  } catch {
    return null;
  }
}

export class StorageFullError extends Error {
  constructor() {
    super("This browser's storage for CodeForge is full. Delete or export some projects.");
  }
}

export function saveProject(p: Project): void {
  const json = JSON.stringify(p);
  const meta: ProjectMeta = {
    id: p.id,
    title: p.title,
    runtime: p.runtime,
    template: p.template,
    files: p.files.length,
    bytes: json.length,
    updatedAt: p.updatedAt,
  };
  try {
    localStorage.setItem(KEY(p.id), json);
    localStorage.setItem(INDEX, JSON.stringify([meta, ...readIndex().filter((m) => m.id !== p.id)]));
    localStorage.setItem(LAST, p.id);
  } catch {
    throw new StorageFullError();
  }
}

export function deleteProject(id: string): void {
  localStorage.removeItem(KEY(id));
  localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((m) => m.id !== id)));
  if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST);
}

export function lastProjectId(): string | null {
  return localStorage.getItem(LAST);
}

/** Rough bytes used by CodeForge in localStorage (UTF-16 doubles it in most browsers). */
export function storageUsed(): number {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith("codeforge:")) n += k.length + (localStorage.getItem(k)?.length ?? 0);
  }
  return n * 2;
}
