import type { ButtonHTMLAttributes, ReactNode } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode };

/** Crimson → gold, for Run / Publish. */
export function HotButton({ className = "", children, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-br from-crimson to-gold px-3.5 py-1.5 text-sm font-semibold text-white shadow-[0_0_24px_-6px_#EF4444] transition hover:brightness-110 active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100 ${className}`}
    >
      {children}
    </button>
  );
}

export function GlassButton({ className = "", children, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-zinc-200 transition hover:bg-white/10 hover:text-white active:scale-[0.97] disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

export function IconButton({ className = "", children, label, ...rest }: Props & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={`inline-grid h-8 w-8 place-items-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}
