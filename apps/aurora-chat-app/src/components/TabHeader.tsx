import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Search, X } from "lucide-react";
import { IconButton, SPRING } from "./ui";
import { t } from "../lib/i18n";

/** The glass bar at the top of each tab, with an optional search box. */
export function TabHeader({
  title, action, searching, q, setQ, onSearch,
}: { title: string; action?: ReactNode; searching?: boolean; q?: string; setQ?: (q: string) => void; onSearch?: () => void }) {
  return (
    <div className="safe-top sticky top-0 z-20 px-3 pt-3">
      <motion.div layout transition={SPRING} className="glass flex h-14 items-center gap-2 rounded-[24px] pl-4 pr-1.5">
        <AnimatePresence mode="wait" initial={false}>
          {searching && setQ ? (
            <motion.div key="s" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex flex-1 items-center gap-2">
              <Search size={18} className="text-white/45" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("Search chats and messages")}
                className="h-10 flex-1 bg-transparent placeholder:text-white/35"
              />
            </motion.div>
          ) : (
            <motion.h1 key="t" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex-1 text-[1.375rem] font-bold tracking-tight">
              {title}
            </motion.h1>
          )}
        </AnimatePresence>
        {onSearch && (
          <IconButton label={searching ? t("Close search") : t("Search")} onClick={onSearch}>
            {searching ? <X size={20} /> : <Search size={20} />}
          </IconButton>
        )}
        {action}
      </motion.div>
    </div>
  );
}

/** Shows text with the first match of q highlighted. */
export function Highlight({ text, q }: { text: string; q: string }) {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded bg-gold/30 px-0.5 text-white">{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}
