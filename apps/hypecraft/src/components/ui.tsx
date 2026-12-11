import { AnimatePresence, motion } from "framer-motion";
import { Compass, ScanSearch, Radio, ShoppingBag, ShieldCheck, Star, X, BadgeCheck, Lock } from "lucide-react";
import { ReactNode, useEffect } from "react";
import { useApp, type Tab } from "../lib/store";
import { cls } from "../lib/util";

/* ---------- Dynamic ambient canvas: light orbs that take the colour of what you're looking at ---------- */
export function Ambient() {
  const { ambient } = useApp();
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-obsidian">
      <motion.div className="absolute -left-[15%] -top-[20%] h-[70vmax] w-[70vmax] rounded-full blur-[110px]"
        animate={{ backgroundColor: ambient, opacity: 0.32 }} transition={{ duration: 1.4, ease: "easeInOut" }} style={{ animation: "drift 26s ease-in-out infinite alternate" }} />
      <motion.div className="absolute -right-[20%] top-[25%] h-[60vmax] w-[60vmax] rounded-full blur-[120px]"
        animate={{ backgroundColor: ambient, opacity: 0.18 }} transition={{ duration: 1.8, ease: "easeInOut" }} style={{ animation: "drift 32s ease-in-out infinite alternate-reverse" }} />
      <div className="absolute bottom-[-25%] left-[20%] h-[55vmax] w-[55vmax] rounded-full bg-[#d4a24c] opacity-[.08] blur-[130px]" style={{ animation: "drift 40s ease-in-out infinite alternate" }} />
      <div className="absolute inset-0 opacity-[.05]" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")" }} />
    </div>
  );
}

/** Makes every .glass surface catch light where the pointer is. */
export function useSpecular() {
  useEffect(() => {
    const on = (e: PointerEvent) => {
      const el = (e.target as HTMLElement)?.closest?.(".glass") as HTMLElement | null; if (!el) return;
      const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    window.addEventListener("pointermove", on, { passive: true }); return () => window.removeEventListener("pointermove", on);
  }, []);
}

/* ---------- Floating morphing dock ---------- */
const TABS: { id: Tab; label: string; Icon: typeof Compass }[] = [
  { id: "explore", label: "Explore", Icon: Compass }, { id: "lens", label: "AI Lens", Icon: ScanSearch }, { id: "drops", label: "Live Drops", Icon: Radio },
  { id: "bag", label: "Bag", Icon: ShoppingBag }, { id: "vault", label: "Vault", Icon: ShieldCheck },
];
export function Dock() {
  const { tab, setTab, bag } = useApp(); const count = bag.reduce((s, l) => s + l.qty, 0);
  return (
    <nav className="fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-40 flex justify-center px-3">
      <div className="glass flex items-center gap-1 rounded-[28px] p-1.5">
        {TABS.map(({ id, label, Icon }) => {
          const on = tab === id;
          return (
            <button key={id} onClick={() => setTab(id)} aria-label={label} aria-current={on ? "page" : undefined}
              className={cls("relative flex h-12 items-center gap-2 rounded-[22px] px-3.5 text-sm font-medium transition-colors", on ? "text-white" : "text-white/55 hover:text-white/85")}>
              {on && <motion.span layoutId="dock-blob" className="led absolute inset-0 rounded-[22px] bg-white/[.12] shadow-[inset_0_1px_0_rgba(255,255,255,.35)]" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
              <motion.span className="relative" whileTap={{ scale: 0.82 }}><Icon size={20} strokeWidth={on ? 2.3 : 1.9} /></motion.span>
              <AnimatePresence initial={false}>
                {on && <motion.span className="relative overflow-hidden whitespace-nowrap" initial={{ width: 0, opacity: 0 }} animate={{ width: "auto", opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 30 }}>{label}</motion.span>}
              </AnimatePresence>
              {id === "bag" && count > 0 && <span className="absolute right-1.5 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-crimson px-1 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(225,29,72,.8)]">{count}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/* ---------- Glass sheet (drawer from the bottom on phones, centred card on desktop) ---------- */
export function Sheet({ open, onClose, children, title, wide }: { open: boolean; onClose: () => void; children: ReactNode; title?: ReactNode; wide?: boolean }) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; }; }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div role="dialog" aria-modal className={cls("glass relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[32px] sm:rounded-[32px] no-scrollbar", wide ? "sm:max-w-4xl" : "sm:max-w-lg")}
            initial={{ y: 60, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 60, opacity: 0, scale: 0.98 }} transition={{ type: "spring", stiffness: 340, damping: 32 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.4 }} onDragEnd={(_, i) => i.offset.y > 120 && onClose()}>
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 pb-2 pt-3" style={{ background: "linear-gradient(rgba(18,20,28,.92), rgba(18,20,28,0))" }}>
              <div className="mx-auto h-1.5 w-10 rounded-full bg-white/20 sm:hidden absolute left-1/2 -translate-x-1/2 top-2" />
              <div className="pt-2 text-lg font-semibold">{title}</div>
              <button onClick={onClose} aria-label="Close" className="mt-2 grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/15"><X size={18} /></button>
            </div>
            <div className="px-5 pb-[max(24px,env(safe-area-inset-bottom))]">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ y: -20, opacity: 0, scale: 0.95 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -20, opacity: 0 }}
            className={cls("glass rounded-full px-5 py-2.5 text-sm font-medium", t.tone === "err" ? "text-rose-200" : "text-white")}>{t.text}</motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Stars({ value, size = 12 }: { value?: number | null; size?: number }) {
  const v = Number(value) || 0;
  return <span className="inline-flex items-center gap-0.5 text-amber-300">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill={i <= Math.round(v) ? "currentColor" : "none"} strokeWidth={1.6} />)}</span>;
}
export const Verified = ({ small }: { small?: boolean }) => (
  <span className={cls("inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-crimson/25 to-gold/25 font-semibold text-amber-200", small ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]")}>
    <BadgeCheck size={small ? 11 : 13} /> Verified
  </span>
);
export const EscrowPill = () => (
  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200 backdrop-blur"><Lock size={11} /> Escrow</span>
);
export const Empty = ({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) => (
  <div className="glass mx-auto mt-10 flex max-w-md flex-col items-center rounded-[32px] px-8 py-10 text-center">
    <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-white/80">{icon}</div>
    <div className="text-lg font-semibold">{title}</div><p className="mt-1 text-sm text-white/55">{text}</p>{action && <div className="mt-5">{action}</div>}
  </div>
);
