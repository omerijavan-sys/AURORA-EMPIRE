// Shared building blocks: avatar, buttons, bottom sheet, toast, the moving background and the dock.
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleDashed, MessageCircle, Phone, Settings, Sparkles, Users } from "lucide-react";
import { hueOf, initials } from "../lib/util";
import { isLight, lite, usePrefs } from "../lib/prefs";
import { t } from "../lib/i18n";

export const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;
export const SOFT = { type: "spring", stiffness: 260, damping: 30 } as const;

export function Backdrop({ accent }: { accent: string }) {
  const light = isLight(usePrefs());
  const h = hueOf(accent);
  const blobs = [
    { x: "-10%", y: "-8%", size: 520, h, a: 0.36, dur: 22 },
    { x: "60%", y: "10%", size: 420, h: (h + 38) % 360, a: 0.22, dur: 28 },
    { x: "20%", y: "62%", size: 560, h: (h + 320) % 360, a: 0.2, dur: 34 },
    { x: "75%", y: "72%", size: 360, h: 40, a: 0.16, dur: 26 },
  ];
  const glow = (b: (typeof blobs)[number]) =>
    `radial-gradient(circle, hsla(${b.h}, 85%, ${light ? 62 : 55}%, ${light ? b.a * 0.7 : b.a}) 0%, hsla(${b.h}, 85%, 45%, 0) 70%)`;
  const still = lite();
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-obsidian">
      {/* Lite mode: the same light, painted once. Moving blurred glows are redrawn every frame. */}
      {still && blobs.map((b, i) => (
        <div key={i} className="absolute rounded-full" style={{ left: b.x, top: b.y, width: b.size * 1.3, height: b.size * 1.3, background: glow(b) }} />
      ))}
      {!still && blobs.map((b, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{ left: b.x, top: b.y, width: b.size, height: b.size, filter: "blur(80px)" }}
          animate={{
            background: glow(b),
            x: [0, 40, -30, 0],
            y: [0, -30, 25, 0],
            scale: [1, 1.08, 0.95, 1],
          }}
          transition={{
            background: { duration: 1.2, ease: "easeInOut" },
            default: { duration: b.dur, repeat: Infinity, ease: "easeInOut" },
          }}
        />
      ))}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27160%27 height=%27160%27%3E%3Cfilter id=%27n%27%3E%3CfeTurbulence baseFrequency=%27.9%27 numOctaves=%273%27/%3E%3C/filter%3E%3Crect width=%27100%25%27 height=%27100%25%27 filter=%27url(%23n)%27/%3E%3C/svg%3E\")",
        }}
      />
      <div
        className={`absolute inset-0 ${light ? "bg-[radial-gradient(ellipse_at_center,transparent_50%,rgba(120,100,80,.12)_100%)]" : "bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(0,0,0,.55)_100%)]"}`}
      />
    </div>
  );
}

export function Avatar({
  name, color = "#e0354b", size = 48, ring, online, group, ai, src,
}: {
  name: string; color?: string; size?: number; ring?: "new" | "seen"; online?: boolean; group?: boolean; ai?: boolean; src?: string | null;
}) {
  const face = (
    <div
      className="relative grid place-items-center overflow-hidden rounded-full font-semibold text-snow"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: ai
          ? "radial-gradient(circle at 30% 25%, #ff8a9a 0%, #e0354b 35%, #5a0f22 70%, #1a0a10 100%)"
          : `radial-gradient(circle at 30% 25%, ${color}ee 0%, ${color}88 45%, #12131c 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,.35), inset 0 -6px 14px rgba(0,0,0,.35)${ai ? ", 0 0 22px rgba(224,53,75,.55)" : ""}`,
      }}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : ai ? (
        <Sparkles size={size * 0.45} className="text-gold-glow drop-shadow-[0_0_6px_rgba(245,198,107,.9)]" />
      ) : group ? (
        <Users size={size * 0.42} />
      ) : (
        initials(name)
      )}
      <span
        className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/25 via-transparent to-transparent"
        style={{ height: "55%" }}
      />
    </div>
  );
  return (
    <div className="relative shrink-0" style={{ width: size + (ring ? 6 : 0), height: size + (ring ? 6 : 0) }}>
      {ring ? (
        <div className={`grid h-full w-full place-items-center rounded-full p-[2.5px] ${ring === "new" ? "ring-story" : "ring-seen"}`}>
          <div className="rounded-full bg-obsidian p-[2px]">{face}</div>
        </div>
      ) : (
        face
      )}
      {online && (
        <span className="absolute bottom-0.5 right-0.5 h-3 w-3 rounded-full border-2 border-obsidian bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" />
      )}
    </div>
  );
}

export function Count({ n, muted }: { n: number; muted?: boolean }) {
  if (!n) return null;
  return (
    <motion.span
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      transition={SPRING}
      className={`${muted ? "bg-white/25" : "led-crimson"} grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[0.6875rem] font-bold text-snow`}
    >
      {n > 99 ? "99+" : n}
    </motion.span>
  );
}

export function IconButton({
  children, onClick, label, className = "", glow,
}: { children: ReactNode; onClick?: () => void; label: string; className?: string; glow?: "crimson" | "gold" }) {
  return (
    <motion.button
      whileTap={{ scale: 0.88 }}
      transition={SPRING}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`grid h-10 w-10 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/10 ${
        glow === "crimson"
          ? "text-crimson-glow drop-shadow-[0_0_8px_rgba(255,77,100,.7)]"
          : glow === "gold"
            ? "text-gold-glow drop-shadow-[0_0_8px_rgba(245,198,107,.7)]"
            : ""
      } ${className}`}
    >
      {children}
    </motion.button>
  );
}

export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            className="glass relative z-10 mb-2 max-h-[86dvh] w-[min(100%-16px,560px)] overflow-y-auto rounded-[32px] p-5 pb-6 no-scrollbar"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "110%" }}
            transition={SOFT}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 120 || info.velocity.y > 600) onClose();
            }}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/25" />
            {title && <h2 className="mb-4 text-lg font-semibold tracking-tight">{title}</h2>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Button({
  children, onClick, disabled, variant = "primary", className = "", type = "button",
}: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "ghost" | "danger"; className?: string; type?: "button" | "submit";
}) {
  const look = {
    primary:
      "bg-gradient-to-b from-[#ff5a70] to-[#b81f38] text-snow shadow-[0_10px_30px_-8px_rgba(224,53,75,.8),inset_0_1px_0_rgba(255,255,255,.4)]",
    ghost: "glass-soft text-white/90",
    danger: "bg-red-500/15 text-red-300 border border-red-400/20",
  }[variant];
  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.96 }}
      transition={SPRING}
      onClick={onClick}
      disabled={disabled}
      className={`relative h-12 rounded-2xl px-5 font-semibold tracking-tight transition-opacity disabled:opacity-40 ${look} ${className}`}
    >
      {children}
    </motion.button>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span
      className="inline-block animate-spin rounded-full border-2"
      style={{ width: size, height: size, borderColor: "color-mix(in srgb, currentColor 25%, transparent)", borderTopColor: "currentColor" }}
    />;
}

export function Toast({ text }: { text: string | null }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          transition={SPRING}
          className="glass fixed left-1/2 top-4 z-[80] -translate-x-1/2 rounded-full px-4 py-2 text-sm"
        >
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export type Tab = "chats" | "status" | "calls" | "aurora" | "settings";

const TABS = [
  { id: "chats", label: "Chats", Icon: MessageCircle },
  { id: "status", label: "Status", Icon: CircleDashed },
  { id: "calls", label: "Calls", Icon: Phone },
  { id: "aurora", label: "Aurora AI", Icon: Sparkles },
  { id: "settings", label: "Settings", Icon: Settings },
] as const;

export function Dock({ tab, onTab, unread, missed }: { tab: Tab; onTab: (t: Tab) => void; unread: number; missed: number }) {
  return (
    <nav className="safe-bottom pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-3">
      <motion.div layout transition={SPRING} className="glass pointer-events-auto flex items-center gap-1 rounded-[30px] p-1.5">
        {TABS.map(({ id, label, Icon }) => {
          const on = tab === id;
          const n = id === "chats" ? unread : id === "calls" ? missed : 0;
          return (
            <motion.button
              key={id}
              layout
              onClick={() => onTab(id)}
              whileTap={{ scale: 0.9 }}
              transition={SPRING}
              aria-label={t(label)}
              aria-current={on}
              className={`relative flex h-12 items-center gap-2 rounded-[24px] px-3.5 ${on ? "text-white" : "text-white/55"}`}
            >
              {on && (
                <motion.span
                  layoutId="dock-pill"
                  transition={SPRING}
                  className="absolute inset-0 rounded-[24px] border border-white/15 bg-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_6px_18px_-6px_rgba(224,53,75,.55)]"
                />
              )}
              <span className="relative">
                <Icon
                  size={21}
                  strokeWidth={on ? 2.3 : 1.9}
                  className={
                    id === "aurora" ? "text-gold-glow drop-shadow-[0_0_6px_rgba(245,198,107,.8)]" : on ? "drop-shadow-[0_0_6px_rgba(255,255,255,.5)]" : ""
                  }
                />
                {n > 0 && (
                  <span className="led-crimson absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.59375rem] font-bold text-snow">
                    {n > 99 ? "99+" : n}
                  </span>
                )}
              </span>
              {on && (
                <motion.span
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: "auto" }}
                  transition={SPRING}
                  className="relative overflow-hidden whitespace-nowrap text-[0.8125rem] font-semibold"
                >
                  {t(label)}
                </motion.span>
              )}
            </motion.button>
          );
        })}
      </motion.div>
    </nav>
  );
}
