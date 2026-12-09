"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./nav";

export function MobileDock() {
  const path = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="glass-strong fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex items-center justify-between rounded-[26px] px-2 py-1.5 lg:hidden"
    >
      {NAV.map(({ href, short, icon: Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        const isUpload = href === "/upload";
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`group flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[10px] font-semibold transition-all duration-300 active:scale-90 ${
              active ? "text-white" : "text-white/50"
            }`}
          >
            <span
              className={`grid size-8 place-items-center rounded-xl transition-all duration-300 ${
                isUpload ? "aura-gradient text-black shadow-[0_0_18px_-2px_rgba(239,68,68,0.7)]" : active ? "bg-white/10" : ""
              }`}
            >
              <Icon className={`size-[19px] ${active && !isUpload ? "text-gold drop-shadow-[0_0_8px_rgba(245,158,11,0.9)]" : ""}`} strokeWidth={active ? 2.4 : 1.9} />
            </span>
            {short}
          </Link>
        );
      })}
    </nav>
  );
}
