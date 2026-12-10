"use client";
// The public storefront. Also rendered inside the dashboard's phone preview, from unsaved edits.

import { ArrowUpRight, BadgeCheck, Instagram, Music2, Youtube, MessageCircle, Twitter } from "lucide-react";
import { formatMoney, percentOff } from "@/lib/money";
import type { Product, PublicStore } from "@/lib/types";

const RING: Record<string, string> = {
  gold: "from-amber-300 via-amber-500 to-orange-600",
  crimson: "from-rose-400 via-red-500 to-red-700",
  emerald: "from-emerald-300 via-emerald-500 to-teal-700",
  violet: "from-violet-300 via-fuchsia-500 to-indigo-700",
};

const TYPE_LABEL: Record<Product["type"], string> = {
  download: "Digital download",
  coaching: "1:1 session",
  community: "Community access",
  link: "Link",
};

export function StoreView({ store, onSelect, compact = false }: { store: PublicStore; onSelect: (p: Product) => void; compact?: boolean }) {
  const { profile } = store;
  const s = profile.socials;
  const socials = [
    s.instagram && { href: `https://instagram.com/${s.instagram}`, icon: Instagram, label: "Instagram" },
    s.tiktok && { href: `https://www.tiktok.com/@${s.tiktok}`, icon: Music2, label: "TikTok" },
    s.youtube && { href: `https://youtube.com/@${s.youtube}`, icon: Youtube, label: "YouTube" },
    s.x && { href: `https://x.com/${s.x}`, icon: Twitter, label: "X" },
    s.whatsapp && { href: `https://wa.me/${s.whatsapp.replace(/\D/g, "")}`, icon: MessageCircle, label: "WhatsApp" },
  ].filter(Boolean) as { href: string; icon: typeof Instagram; label: string }[];

  return (
    <div className={`mx-auto w-full max-w-md ${compact ? "px-4 pb-10 pt-8" : "px-5 pb-24 pt-12"}`}>
      <header className="flex flex-col items-center text-center">
        <div className={`rounded-full bg-gradient-to-br p-[2.5px] ${RING[profile.accent] ?? RING.gold}`}>
          <div className="grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-charcoal text-5xl">
            {profile.avatarUrl ? <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" /> : <span aria-hidden>{profile.avatarEmoji}</span>}
          </div>
        </div>
        <h1 className="mt-4 flex items-center gap-1.5 text-2xl font-bold tracking-tight">
          {profile.displayName}
          <BadgeCheck className="h-5 w-5 text-emerald" aria-label="Verified payouts" />
        </h1>
        <p className="mt-0.5 text-sm text-white/45">@{store.username}</p>
        {profile.bio && <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-white/75 text-balance">{profile.bio}</p>}
        {socials.length > 0 && (
          <div className="mt-4 flex gap-2.5">
            {socials.map(({ href, icon: Icon, label }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="glass grid h-10 w-10 place-items-center rounded-full text-white/80 transition hover:text-white">
                <Icon className="h-[18px] w-[18px]" />
              </a>
            ))}
          </div>
        )}
      </header>

      <ul className="mt-8 space-y-3">
        {store.products.length === 0 && <li className="glass rounded-3xl p-6 text-center text-sm text-white/50">No products yet.</li>}
        {store.products.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} currency={store.currency} onSelect={onSelect} />
          </li>
        ))}
      </ul>

      <p className="mt-10 text-center text-xs text-white/30">
        Powered by <span className="font-semibold text-white/50">PrimeStall</span> · Secure checkout by Paystack
      </p>
    </div>
  );
}

function ProductCard({ product: p, currency, onSelect }: { product: Product; currency: string; onSelect: (p: Product) => void }) {
  const off = percentOff(p.priceMinor, p.compareAtMinor);
  const isLink = p.type === "link";
  return (
    <button
      type="button"
      onClick={() => onSelect(p)}
      className="glass group flex w-full items-center gap-4 rounded-3xl p-3.5 text-left transition active:scale-[0.985] hover:bg-white/[0.07]"
    >
      <span className="relative grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-white/10 to-white/[0.02] text-3xl ring-1 ring-white/10">
        <span aria-hidden>{p.emoji}</span>
        {off > 0 && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-crimson px-1.5 py-0.5 text-[10px] font-bold text-white shadow-lg shadow-red-500/30">-{off}%</span>}
      </span>
      <span className="min-w-0 flex-1">
        {p.badge && (
          <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-crimson/15 px-2 py-0.5 text-[11px] font-semibold text-red-300 ring-1 ring-crimson/30">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-crimson" />
            {p.badge}
          </span>
        )}
        <span className="block truncate text-[15px] font-semibold">{p.title}</span>
        <span className="block truncate text-[13px] text-white/50">{p.subtitle || TYPE_LABEL[p.type]}</span>
      </span>
      <span className="shrink-0 text-right">
        {isLink ? (
          <ArrowUpRight className="h-5 w-5 text-white/50 transition group-hover:text-white" />
        ) : (
          <>
            <span className="block text-[15px] font-bold text-gold">{p.priceMinor === 0 ? "Free" : formatMoney(p.priceMinor, currency)}</span>
            {off > 0 && <span className="block text-xs text-white/35 line-through">{formatMoney(p.compareAtMinor!, currency)}</span>}
          </>
        )}
      </span>
    </button>
  );
}

export function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto h-[760px] w-[372px] rounded-[56px] bg-gradient-to-b from-zinc-700 via-zinc-900 to-zinc-800 p-[11px] shadow-[0_40px_120px_-30px_rgba(245,158,11,0.25)]">
      <div className="relative h-full w-full overflow-hidden rounded-[46px] bg-obsidian">
        <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 h-[30px] w-[108px] -translate-x-1/2 rounded-full bg-black" />
        <div className="aurora-bg no-scrollbar h-full overflow-y-auto pt-6">{children}</div>
      </div>
    </div>
  );
}
