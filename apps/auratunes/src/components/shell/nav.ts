import { Compass, Flame, Library, Sparkles, UploadCloud, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: LucideIcon;
}

export const NAV: NavItem[] = [
  { href: "/", label: "Discover", short: "Discover", icon: Compass },
  { href: "/trending", label: "Trending Beats", short: "Trending", icon: Flame },
  { href: "/ai-drops", label: "AI Drops", short: "AI Drops", icon: Sparkles },
  { href: "/library", label: "My Library", short: "Library", icon: Library },
  { href: "/upload", label: "Upload Track", short: "Upload", icon: UploadCloud },
];
