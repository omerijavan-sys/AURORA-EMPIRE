// Publishing from the browser. Tries the Cloudflare ledger (/api/sandboxes, D1) first; when that isn't there
// (static host, offline, `next dev`) it falls back to a self-contained #c= link.

import { MAX_SNAPSHOT_BYTES, SANDBOX_ID, parseSnapshot, snapshotBytes, type Snapshot } from "../project/snapshot.ts";
import { encodeHash } from "./hash.ts";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const PUBLISHED_KEY = "codeforge:published:v1";

export interface Published {
  id: string | null;
  url: string;
  mode: "cloud" | "link";
  title: string;
  deleteToken?: string;
  createdAt: number;
  /** Why the cloud ledger wasn't used, when mode is "link". */
  note?: string;
}

export function appUrl(path: string): string {
  return `${location.origin}${base}${path}`;
}

export function shareUrlFor(id: string): string {
  return appUrl(`/s/${id}/`);
}

export function hashUrlFor(s: Snapshot): string {
  return appUrl(`/s/#c=${encodeHash(s)}`);
}

export async function publish(s: Snapshot): Promise<Published> {
  const bytes = snapshotBytes(s);
  const linkResult = (note: string): Published => ({ id: null, url: hashUrlFor(s), mode: "link", title: s.title, createdAt: Date.now(), note });
  if (bytes > MAX_SNAPSHOT_BYTES) {
    return linkResult(`The project is ${(bytes / 1024).toFixed(1)} KB; short links hold up to 16 KB, so the code travels inside the link instead.`);
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) return linkResult("You're offline, so the code travels inside the link.");
  try {
    const res = await fetch(`${base}/api/sandboxes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ snapshot: s }),
    });
    const ctype = res.headers.get("content-type") ?? "";
    if (!ctype.includes("application/json")) return linkResult("Short links need the Cloudflare deployment; this link carries the code instead.");
    const body = (await res.json()) as { id?: string; deleteToken?: string; error?: string };
    if (!res.ok || !body.id) {
      if (res.status === 429 || res.status === 413 || res.status === 400) throw new Error(body.error ?? `Publish failed (${res.status})`);
      return linkResult(body.error ?? `The ledger answered ${res.status}; this link carries the code instead.`);
    }
    const out: Published = { id: body.id, url: shareUrlFor(body.id), mode: "cloud", title: s.title, deleteToken: body.deleteToken, createdAt: Date.now() };
    remember(out);
    return out;
  } catch (err) {
    if (err instanceof TypeError) return linkResult("Couldn't reach the ledger; this link carries the code instead.");
    throw err;
  }
}

export async function fetchPublished(id: string): Promise<{ snapshot: Snapshot; views: number; createdAt: string }> {
  if (!SANDBOX_ID.test(id)) throw new Error("That isn't a valid app link.");
  const res = await fetch(`${base}/api/sandboxes/${encodeURIComponent(id)}`);
  const ctype = res.headers.get("content-type") ?? "";
  if (!ctype.includes("application/json")) throw new Error("Published apps need the CodeForge cloud deployment.");
  const body = (await res.json()) as { data?: string; views?: number; createdAt?: string; error?: string };
  if (!res.ok || !body.data) throw new Error(body.error ?? `Couldn't open this app (${res.status}).`);
  return { snapshot: parseSnapshot(JSON.parse(body.data)), views: body.views ?? 0, createdAt: body.createdAt ?? "" };
}

export async function unpublish(p: Published): Promise<void> {
  if (!p.id || !p.deleteToken) return;
  const res = await fetch(`${base}/api/sandboxes/${encodeURIComponent(p.id)}`, { method: "DELETE", headers: { authorization: `Bearer ${p.deleteToken}` } });
  if (!res.ok && res.status !== 404) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Couldn't unpublish (${res.status})`);
  }
  forget(p.id);
}

export function listPublished(): Published[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PUBLISHED_KEY) ?? "[]") as Published[];
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function remember(p: Published) {
  const all = [p, ...listPublished().filter((x) => x.id !== p.id)].slice(0, 200);
  try {
    localStorage.setItem(PUBLISHED_KEY, JSON.stringify(all));
  } catch {
    // Storage full: the link still works, only "unpublish" is lost.
  }
}

function forget(id: string) {
  localStorage.setItem(PUBLISHED_KEY, JSON.stringify(listPublished().filter((x) => x.id !== id)));
}
