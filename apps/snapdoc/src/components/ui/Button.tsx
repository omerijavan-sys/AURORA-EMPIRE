import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "glass" | "danger" | "gold";

const variants: Record<Variant, string> = {
  primary: "bg-gradient-to-r from-gold to-amber-300 text-black shadow-[0_8px_30px_-8px_rgb(245_158_11/0.55)] hover:brightness-110",
  glass: "glass text-white/90 hover:bg-white/10",
  danger: "border border-crimson/40 bg-crimson/10 text-crimson hover:bg-crimson/20",
  gold: "border border-gold/40 bg-gold/10 text-gold hover:bg-gold/20",
};

export function Button({ variant = "glass", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 ${variants[variant]} ${className}`}
      {...rest}
    />
  );
}
