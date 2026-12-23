import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Connectors: the person's own Gmail, Google Calendar, GitHub and other apps, linked through Composio on the server
 * (aurora-ai-connectors). The app never sees a token or the Composio key: it only asks the server for the person's state,
 * for a link to sign in to an app, to disconnect one, and to confirm or cancel an action Aurora prepared in chat.
 */
const URL_ = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/aurora-ai-connectors`;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export type AppState = "connected" | "not_connected" | "pending" | "reconnect";
/** How an app connects: sign in on its page, enter your own key on Composio's page, nothing to do, or not possible yet. */
export type How = "signin" | "key" | "none" | "unavailable";
export type ConnectorApp = { slug: string; name: string; description: string; note: string | null; logo: string | null; featured: boolean; how: How; can_write: boolean; status: AppState; usable: boolean };
/** One app from Composio's whole catalog (the Connectors page search). */
export type CatalogApp = { slug: string; name: string; description: string; logo: string | null; categories: string[]; how: How; featured: boolean; status: AppState; usable: boolean };
export type ConnectorsView = { configured: boolean; synced: boolean; plan: string; admin: boolean; limit: number | null; count: number; apps: ConnectorApp[] };
/** An action Aurora prepared in chat: nothing happens until the person confirms it. */
export type PendingAction = { id: string; toolkit: string; app: string; tool: string; summary: string; arguments: Record<string, unknown> };

export class ConnectorError extends Error {
  upgrade: boolean; signin: boolean; reconnect: boolean; unavailable: boolean;
  constructor(message: string, o: { upgrade?: boolean; signin?: boolean; reconnect?: boolean; unavailable?: boolean } = {}) { super(message); this.upgrade = !!o.upgrade; this.signin = !!o.signin; this.reconnect = !!o.reconnect; this.unavailable = !!o.unavailable; }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ConnectorError("Sign in with your Primegram X account to use connectors.", { signin: true });
  let r: Response;
  try {
    r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  } catch { throw new ConnectorError("You seem to be offline. Check your connection and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ConnectorError(j.error || "Something went wrong. Please try again.", { upgrade: j.upgrade, signin: j.signin, reconnect: j.reconnect, unavailable: j.unavailable });
  return j as T;
}

// ---------- the person's apps, shared by the Connectors page and the chat ----------
let state: ConnectorsView | null = null;
const subs = new Set<() => void>();
const set = (v: ConnectorsView | null) => { state = v; subs.forEach((f) => f()); };
export const useConnectors = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
/** Connectors are switched on (the server has its Composio key), as last checked. */
export const connectorsOn = () => !!state?.configured;
/** Words that point at one of the apps (same list as the server's), so Aether-V1 questions about them reach the chat with tools. */
export const APP_WORDS = /\b(gmail|e-?mails?|inbox|mail|calendar|schedule|meetings?|events?|appointments?|agenda|github|repos?|repository|repositories|issues?|pull requests?|prs?|google drive|drive|files?|documents?|docs?|spreadsheets?|sheets?|slack|channels?|notion|notes?|pages?|wiki|discord|servers?|guilds?)\b/i;
/** App names said outright: these reach the chat with tools even before anything is connected, so Aurora can say how to connect. */
const APP_NAMES = /\b(gmail|google calendar|github|google drive|slack|notion|discord|my (e-?mails?|inbox|calendar|schedule|repos?|files))\b/i;
const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The person's connected apps by name ("HubSpot", "Trello"), so a question about one reaches the chat with tools. */
const namedApp = (q: string) => {
  const names = (state?.apps ?? []).filter((a) => a.usable && !a.featured && a.name.length > 2).map((a) => escape(a.name.toLowerCase()));
  return names.length > 0 && new RegExp(`\\b(${names.join("|")})\\b`, "i").test(q);
};
/** Does this question need the person's apps? */
export const aboutApps = (q: string) => connectorsOn() && (APP_NAMES.test(q) || namedApp(q) || ((state?.apps ?? []).some((a) => a.usable) && APP_WORDS.test(q)));
export const connectedNames = () => (state?.apps ?? []).filter((a) => a.usable).map((a) => a.name);

export async function refreshConnectors(): Promise<ConnectorsView> { const v = await call<ConnectorsView>({ action: "list" }); set(v); return v; }
/** One page of Composio's catalog, searched by name or what the app does. */
export const catalog = (search: string, cursor?: string | null) =>
  call<{ items: CatalogApp[]; next: string | null; total: number | null }>({ action: "catalog", ...(search ? { search } : {}), ...(cursor ? { cursor } : {}) });
/** Starts signing in to an app: returns Composio's page to open (key: you'll enter your own key there). Coming back lands on /ai/?connectors=return. An app with no sign-in is on at once (already). */
export async function connectApp(slug: string): Promise<{ url?: string; already?: boolean; key?: boolean }> {
  const r = await call<{ url?: string; already?: boolean; key?: boolean } & Partial<ConnectorsView>>({ action: "connect", toolkit: slug, return_to: `${location.origin}${location.pathname}` });
  if (r.already && r.apps) set(r as ConnectorsView);
  return r;
}
export async function disconnectApp(slug: string): Promise<void> { set(await call<ConnectorsView>({ action: "disconnect", toolkit: slug })); }
export const confirmAction = (id: string) => call<{ ok: boolean; summary: string; app: string }>({ action: "confirm", id });
export const cancelAction = (id: string) => call<{ ok: boolean }>({ action: "cancel", id });
export const forgetConnectors = () => set(null);

/** Readable names for an action's arguments on the confirm card. */
const LABELS: Record<string, string> = {
  recipient_email: "To", to: "To", cc: "Cc", bcc: "Bcc", extra_recipients: "Also to", subject: "Subject", body: "Message", message_body: "Message",
  summary: "Title", start_datetime: "Starts", end_datetime: "Ends", event_duration_hour: "Hours", event_duration_minutes: "Minutes", timezone: "Time zone",
  attendees: "Guests", location: "Place", description: "Details", owner: "Owner", repo: "Repository", title: "Title", labels: "Labels",
  assignees: "Assignees", channel: "Channel", text: "Message", markdown: "Text", parent_id: "Inside",
};
export const argLabel = (k: string) => LABELS[k] ?? k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export const argValue = (v: unknown) => typeof v === "string" ? v : Array.isArray(v) ? v.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(", ") : JSON.stringify(v);
