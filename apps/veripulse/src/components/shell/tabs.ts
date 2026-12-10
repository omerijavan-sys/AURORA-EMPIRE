import { Archive, Camera, ShieldCheck, type LucideIcon } from "lucide-react";

export type TabId = "capture" | "verify" | "vault";

export const TABS: { id: TabId; label: string; short: string; icon: LucideIcon }[] = [
  { id: "capture", label: "Live Capture", short: "Capture", icon: Camera },
  { id: "verify", label: "Verify Media", short: "Verify", icon: ShieldCheck },
  { id: "vault", label: "My Vault", short: "Vault", icon: Archive },
];

export function tabFromHash(hash: string): TabId {
  const id = hash.replace(/^#/, "");
  return TABS.some((t) => t.id === id) ? (id as TabId) : "capture";
}
