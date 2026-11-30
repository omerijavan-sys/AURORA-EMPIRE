"use client";

/** The parts around every page: bottom bar, invite memory and offline support. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { auroraHit } from "@/lib/client/hit";
import { rememberRef } from "@/lib/client/storage";

const TABS = [
  { href: "/", label: "Home", icon: "M3 11 12 3l9 8v10h-6v-6H9v6H3z" },
  { href: "/inbox", label: "Inbox", icon: "M3 5h18v14H3zm2 2.5V8l7 5 7-5v-.5z" },
  { href: "/wall", label: "Wall", icon: "M3 3h8v10H3zm10 0h8v6h-8zm0 8h8v10h-8zM3 15h8v6H3z" },
  { href: "/drop", label: "Drop", icon: "M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13z" },
  { href: "/cards", label: "Cards", icon: "M6 2h12a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zm6 15-4-3.600c-2-2-.4-5 1.800-4.600.900.100 1.700.700 2.200 1.500.500-.800 1.300-1.400 2.200-1.500 2.200-.400 3.800 2.600 1.800 4.600z" },
];

export function BottomBar() {
  const path = usePathname();
  if (path.startsWith("/c/") || path.startsWith("/admin")) return null;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-night/95 pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-md">
        {TABS.map((tab) => {
          const here = tab.href === "/" ? path === "/" : path.startsWith(tab.href);
          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                prefetch={false}
                aria-current={here ? "page" : undefined}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-bold ${here ? "text-pink" : "text-mist"}`}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                  <path d={tab.icon} fill="currentColor" />
                </svg>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Boot() {
  useEffect(() => {
    auroraHit("crush");
    rememberRef(new URLSearchParams(window.location.search).get("ref"));
    // Service workers need https or localhost, and would get in the way while developing.
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
