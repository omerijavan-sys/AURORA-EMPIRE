"use client";

import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Loader2, LogOut } from "lucide-react";
import { useData } from "@/components/data";
import { nameOf } from "@/lib/account";

/** Sign in with Primegram, or the signed-in person's avatar and menu. Nothing at all while the backend is off. */
export function AccountButton() {
  const { backend, account, status, signIn, signOut } = useData();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!backend) return null;

  if (!account) {
    return (
      <button
        type="button"
        onClick={signIn}
        disabled={status === "signing-in"}
        className="aura-gradient inline-flex h-12 shrink-0 items-center gap-2 rounded-2xl px-4 text-sm font-extrabold tracking-tight text-black shadow-[0_0_24px_-4px_rgba(245,158,11,0.7)] transition-transform hover:scale-105 active:scale-95 disabled:opacity-80"
      >
        {status === "signing-in" ? <Loader2 className="size-4 animate-spin" /> : null}
        {status === "signing-in" ? "Signing in…" : "Sign in"}
      </button>
    );
  }

  const p = account.profile;
  const name = nameOf(p);
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account: ${name}`}
        className="aura-gradient grid size-12 place-items-center overflow-hidden rounded-2xl p-[2px] shadow-[0_0_24px_-4px_rgba(245,158,11,0.7)] transition-transform hover:scale-105"
      >
        <Avatar url={p.avatar_url} name={name} />
      </button>
      {open && (
        <div role="menu" className="glass-strong absolute right-0 top-[calc(100%+10px)] z-50 w-64 rounded-2xl p-2 animate-rise">
          <div className="flex items-center gap-3 p-2.5">
            <span className="aura-gradient grid size-11 shrink-0 overflow-hidden rounded-xl p-[2px]">
              <Avatar url={p.avatar_url} name={name} />
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-1 truncate text-sm font-bold">
                {name}
                {p.is_verified && <BadgeCheck className="size-4 shrink-0 fill-gold text-black" aria-label="Verified" />}
              </p>
              {p.username && <p className="truncate text-xs text-white/50">@{p.username}</p>}
            </div>
          </div>
          <p className="px-2.5 pb-2 text-[11px] text-white/40">Signed in with Primegram</p>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              signOut();
            }}
            className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function Avatar({ url, name }: { url: string | null; name: string }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- remote avatar, no image optimiser in a static export
    return <img src={url} alt="" referrerPolicy="no-referrer" className="size-full rounded-[14px] bg-charcoal object-cover" />;
  }
  return <span className="grid size-full place-items-center rounded-[14px] bg-charcoal text-sm font-extrabold text-gold">{name.slice(0, 1).toUpperCase()}</span>;
}
