"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { Logo } from "./Logo";
import { NAV } from "./nav";

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="glass fixed inset-y-4 left-4 z-30 hidden w-64 flex-col rounded-[28px] p-4 lg:flex">
      <Link href="/" className="px-2 pb-6 pt-2" aria-label="AuraTunes home">
        <Logo />
      </Link>

      <nav aria-label="Primary" className="flex flex-col gap-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`group relative flex items-center gap-3 rounded-2xl px-3.5 py-3 text-[14px] font-semibold tracking-tight transition-all duration-300 ${
                active
                  ? "bg-white/[0.09] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]"
                  : "text-white/55 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              {active && <span className="aura-gradient absolute -left-4 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full shadow-[0_0_14px_2px_rgba(239,68,68,0.8)]" />}
              <Icon
                className={`size-[19px] transition-transform duration-300 group-hover:scale-110 ${active ? "text-gold drop-shadow-[0_0_8px_rgba(245,158,11,0.8)]" : ""}`}
                strokeWidth={active ? 2.3 : 1.9}
              />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="relative mt-auto overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-crimson/20 via-transparent to-gold/20 p-4">
        <div className="absolute -right-6 -top-6 size-24 rounded-full bg-gold/30 blur-2xl animate-glow" />
        <p className="relative text-[13px] font-bold tracking-tight">Producer?</p>
        <p className="relative mt-1 text-xs leading-relaxed text-white/60">License your beats and get paid per unlock.</p>
        <Link href="/upload" className="relative mt-3 inline-flex items-center gap-1 text-xs font-bold text-gold transition-all hover:gap-2">
          Start selling <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    </aside>
  );
}
