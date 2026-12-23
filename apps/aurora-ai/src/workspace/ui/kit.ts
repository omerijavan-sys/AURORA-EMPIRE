/** Aurora Workspace's shared looks, the same as Aura Code and the rest of Aurora AI. */
export const btn = "inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40";
export const primary = `${btn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`;
export const ghost = `${btn} bg-white/10 text-white hover:bg-white/15`;
export const danger = `${btn} bg-rose-500/20 text-rose-100 hover:bg-rose-500/30`;
export const iconBtn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/15 disabled:opacity-40";
export const field = "w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/40 focus:border-cyan-300/70";
export const panel = "rounded-2xl border border-white/10 bg-white/[0.04]";
export const label = "text-[10px] font-semibold uppercase tracking-wider text-white/40";
export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
