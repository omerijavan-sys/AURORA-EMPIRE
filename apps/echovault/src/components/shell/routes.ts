import { Archive, Mic, type LucideIcon } from "lucide-react";

export type Route = { view: "record" } | { view: "vault" } | { view: "session"; id: string };
export type TabId = "record" | "vault";

export const TABS: { id: TabId; label: string; short: string; icon: LucideIcon }[] = [
  { id: "record", label: "Record & Drop", short: "Record", icon: Mic },
  { id: "vault", label: "Offline Vault", short: "Vault", icon: Archive },
];

export function routeFromHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  if (h.startsWith("s/") && h.length > 2) return { view: "session", id: decodeURIComponent(h.slice(2)) };
  if (h === "vault") return { view: "vault" };
  return { view: "record" };
}

export function hashFor(r: Route): string {
  return r.view === "session" ? `#s/${encodeURIComponent(r.id)}` : `#${r.view}`;
}
