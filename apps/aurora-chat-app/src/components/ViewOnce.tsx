// Full-screen viewer for view-once photos and videos. The file is fetched once, shown, then let go.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Message } from "../lib/types";
import { Spinner } from "./ui";
import { t } from "../lib/i18n";

export function ViewOnceViewer({ m, onClose }: { m: Message | null; onClose(): void }) {
  const { toast } = useApp();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!m) return;
    let live = true;
    let local: string | null = null;
    setSrc(null);
    backend
      .openViewOnce(m)
      .then((url) => fetch(url))
      .then((r) => {
        if (!r.ok) throw new Error(t("Already opened."));
        return r.blob();
      })
      .then((b) => {
        local = URL.createObjectURL(b);
        if (live) setSrc(local);
      })
      .catch((e: Error) => {
        if (!live) return;
        toast(e.message || t("Couldn't open it"));
        onClose();
      });
    return () => {
      live = false;
      if (local) URL.revokeObjectURL(local);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.id]);

  return (
    <AnimatePresence>
      {m && (
        <motion.div
          className="theme-dark fixed inset-0 z-[60] grid place-items-center bg-black"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button onClick={onClose} aria-label={t("Close")} className="safe-top absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/10">
            <X size={22} />
          </button>
          <p className="safe-top absolute left-4 top-5 text-sm text-white/60">{t("View once · closes for good")}</p>
          {!src ? (
            <Spinner size={28} />
          ) : m.kind === "video" ? (
            <video src={src} autoPlay playsInline controls controlsList="nodownload" className="max-h-full max-w-full" />
          ) : (
            <img src={src} alt="" draggable={false} className="max-h-full max-w-full select-none object-contain" />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
