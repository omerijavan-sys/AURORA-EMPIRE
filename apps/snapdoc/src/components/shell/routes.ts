import { Archive, ScanLine, type LucideIcon } from "lucide-react";

export type Route = { view: "scan" } | { view: "vault" } | { view: "doc"; id: string };
export type TabId = "scan" | "vault";

export const TABS: { id: TabId; label: string; short: string; icon: LucideIcon }[] = [
  { id: "scan", label: "Scanner Studio", short: "Scan", icon: ScanLine },
  { id: "vault", label: "Encrypted Vault", short: "Vault", icon: Archive },
];

export function routeFromHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  if (h.startsWith("d/") && h.length > 2) return { view: "doc", id: decodeURIComponent(h.slice(2)) };
  if (h === "vault") return { view: "vault" };
  return { view: "scan" };
}

export function hashFor(r: Route): string {
  return r.view === "doc" ? `#d/${encodeURIComponent(r.id)}` : `#${r.view}`;
}
