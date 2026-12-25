// Status: 24-hour updates from the people you chat with, a viewer and a composer.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Eye, Palette, Plus, Send, Type, X } from "lucide-react";
import { GallerySheet, hasGallery } from "../components/Gallery";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { StatusGroup, StatusViewer } from "../lib/types";
import { ago, STATUS_GRADIENTS } from "../lib/util";
import { Avatar, Button, SOFT, SPRING, Spinner } from "../components/ui";
import { TabHeader } from "../components/TabHeader";
import { t } from "../lib/i18n";
import { crosspost, loadShareTargets, rememberedPicks, rememberPicks, targetKey, type ShareTarget } from "../lib/accounts";

const SHOW_FOR = 5500;

export function StatusTab() {
  const { me, statuses } = useApp();
  const [open, setOpen] = useState<StatusGroup | null>(null);
  const [composing, setComposing] = useState(false);
  const mine = statuses.find((g) => g.profile.id === me.id);
  const others = statuses.filter((g) => g.profile.id !== me.id && g.items.length);
  const fresh = others.filter((g) => g.items.some((s) => !s.viewed));
  const seen = others.filter((g) => g.items.every((s) => s.viewed));

  return (
    <div className="flex h-full flex-col">
      <TabHeader
        title={t("Status")}
        action={
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => setComposing(true)}
            className="led-crimson mr-1 grid h-9 w-9 place-items-center rounded-full"
            aria-label={t("New status")}
          >
            <Plus size={20} />
          </motion.button>
        }
      />
      <div className="flex-1 overflow-y-auto px-2 pb-28 no-scrollbar">
        <button
          onClick={() => (mine?.items.length ? setOpen(mine) : setComposing(true))}
          className="mt-1 flex w-full items-center gap-3 rounded-[22px] px-3 py-3 text-left hover:bg-white/[0.04]"
        >
          <Avatar name={me.display_name} color={me.accent_color} size={56} ring={mine?.items.length ? "seen" : undefined} />
          <div className="flex-1">
            <p className="font-semibold">{t("My status")}</p>
            <p className="text-[0.8125rem] text-white/50">
              {mine?.items.length
                ? (mine.items.length === 1 ? t("1 update") : t("{n} updates", { n: mine.items.length })) + ` · ${ago(mine.items[mine.items.length - 1].created_at)}`
                : t("Tap to add a status update")}
            </p>
          </div>
        </button>
        <Section title={t("Recent updates")} groups={fresh} onOpen={setOpen} />
        <Section title={t("Viewed updates")} groups={seen} onOpen={setOpen} />
        {!others.length && <p className="px-4 py-10 text-center text-sm text-white/40">{t("No updates from your contacts yet.")}</p>}
        <p className="mt-6 px-4 text-center text-[0.6875rem] text-white/30">
          {t("Status updates disappear after 24 hours and are only visible to people you chat with.")}
        </p>
      </div>
      <AnimatePresence>{open && <StatusViewerScreen group={open} onClose={() => setOpen(null)} />}</AnimatePresence>
      <AnimatePresence>{composing && <NewStatus onClose={() => setComposing(false)} />}</AnimatePresence>
    </div>
  );
}

function Section({ title, groups, onOpen }: { title: string; groups: StatusGroup[]; onOpen(g: StatusGroup): void }) {
  if (!groups.length) return null;
  return (
    <>
      <p className="px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wider text-white/40">{title}</p>
      {groups.map((g) => (
        <motion.button
          key={g.profile.id}
          whileTap={{ scale: 0.98 }}
          transition={SPRING}
          onClick={() => onOpen(g)}
          className="flex w-full items-center gap-3 rounded-[22px] px-3 py-2.5 text-left hover:bg-white/[0.04]"
        >
          <Avatar name={g.profile.display_name} color={g.profile.accent_color} size={56} ring={g.items.every((s) => s.viewed) ? "seen" : "new"} />
          <div>
            <p className="font-semibold">{g.profile.display_name}</p>
            <p className="text-[0.8125rem] text-white/50">{ago(g.items[g.items.length - 1].created_at)}</p>
          </div>
        </motion.button>
      ))}
    </>
  );
}

export function StatusViewerScreen({ group, onClose }: { group: StatusGroup; onClose(): void }) {
  const { me, refreshStatuses, toast } = useApp();
  const first = Math.max(0, group.items.findIndex((s) => !s.viewed));
  const [i, setI] = useState(first);
  const [held, setHeld] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reply, setReply] = useState("");
  const [viewers, setViewers] = useState<StatusViewer[] | null>(null);
  const [src, setSrc] = useState<string | undefined>();
  const [length, setLength] = useState<number | null>(null);
  const mine = group.profile.id === me.id;
  const item = group.items[i];
  const elapsed = useRef(0);
  const last = useRef(performance.now());

  useEffect(() => {
    if (!item) return;
    elapsed.current = 0;
    setProgress(0);
    setLength(null);
    setSrc(item.localUrl);
    if (!item.localUrl && item.media_path && item.media_path !== "local") backend.mediaUrl("statuses", item.media_path).then(setSrc).catch(() => undefined);
    if (!mine && !item.viewed) void backend.viewStatus(item.id);
    if (mine) backend.statusViewers(item.id).then(setViewers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  useEffect(() => {
    let frame = 0;
    last.current = performance.now();
    const step = (now: number) => {
      const dt = now - last.current;
      last.current = now;
      if (!held && !reply) {
        elapsed.current += dt;
        const p = elapsed.current / (length ? length * 1000 : SHOW_FOR);
        setProgress(Math.min(1, p));
        if (p >= 1) {
          next();
          return;
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  });

  const close = () => {
    refreshStatuses();
    onClose();
  };
  const next = () => (i < group.items.length - 1 ? setI(i + 1) : close());
  const prev = () => {
    if (i > 0) setI(i - 1);
    else elapsed.current = 0;
  };
  const send = async () => {
    const text = reply.trim();
    if (!text || !item) return;
    const conv = await backend.startDirect(group.profile.id);
    await backend.sendMessage(conv, {
      kind: "text",
      body: `↪︎ Replying to status: “${item.body ?? (item.kind === "photo" ? "📷 Photo" : "🎥 Video")}”\n${text}`,
    });
    setReply("");
    toast(t("Reply sent"));
  };

  if (!item) return null;
  return (
    <motion.div
      className="theme-dark fixed inset-0 z-[60] bg-black"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={SOFT}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.5 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 140) close();
      }}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={item.id}
          className="absolute inset-0 grid place-items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{ background: item.kind === "text" ? (item.bg_gradient ?? STATUS_GRADIENTS[0]) : "#000" }}
        >
          {item.kind === "text" && (
            <p className="max-w-[86%] whitespace-pre-wrap text-center text-[1.875rem] font-bold leading-tight tracking-tight drop-shadow-[0_2px_20px_rgba(0,0,0,.4)]">
              {item.body}
            </p>
          )}
          {item.kind === "photo" && (src ? <img src={src} alt="" className="max-h-full max-w-full object-contain" /> : <Spinner size={28} />)}
          {item.kind === "video" &&
            (src ? (
              <video src={src} autoPlay playsInline className="max-h-full max-w-full" onLoadedMetadata={(e) => setLength(e.currentTarget.duration)} />
            ) : (
              <Spinner size={28} />
            ))}
          {item.kind !== "text" && item.body && (
            <p className="glass absolute bottom-28 max-w-[88%] rounded-2xl px-4 py-2 text-center">{item.body}</p>
          )}
        </motion.div>
      </AnimatePresence>
      <div className="absolute inset-0 flex" onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)}>
        <button className="h-full w-1/3" onClick={prev} aria-label={t("Previous")} />
        <button className="h-full flex-1" onClick={next} aria-label={t("Next")} />
      </div>
      <div className="safe-top pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent px-3 pb-8 pt-3">
        <div className="flex gap-1">
          {group.items.map((s, n) => (
            <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,.9)]"
                style={{ width: `${n < i ? 100 : n === i ? progress * 100 : 0}%` }}
              />
            </div>
          ))}
        </div>
        <div className="pointer-events-auto mt-3 flex items-center gap-3">
          <Avatar name={group.profile.display_name} color={group.profile.accent_color} size={38} />
          <div className="flex-1">
            <p className="text-sm font-semibold">{mine ? t("My status") : group.profile.display_name}</p>
            <p className="text-xs text-white/60">{ago(item.created_at)}</p>
          </div>
          <button onClick={close} className="glass grid h-10 w-10 place-items-center rounded-full" aria-label={t("Close")}>
            <X size={20} />
          </button>
        </div>
      </div>
      <div className="safe-bottom absolute inset-x-0 bottom-0 px-3 pb-3">
        {mine ? (
          <Viewers viewers={viewers} onOpen={() => setHeld(true)} onClose={() => setHeld(false)} />
        ) : (
          <div className="glass flex h-14 items-center gap-2 rounded-[28px] pl-5 pr-1.5">
            <input
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder={t("Reply to {name}…", { name: group.profile.display_name.split(" ")[0] })}
              onKeyDown={(e) => e.key === "Enter" && void send()}
              className="min-w-0 flex-1 bg-transparent placeholder:text-white/45"
            />
            {["❤️", "😂", "🔥"].map((e) => (
              <button key={e} onClick={() => setReply(e)} className="text-xl">
                {e}
              </button>
            ))}
            <motion.button
              whileTap={{ scale: 0.85 }}
              onClick={() => void send()}
              disabled={!reply.trim()}
              aria-label={t("Send reply")}
              className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-[#ff5a70] to-[#b81f38] disabled:opacity-40"
            >
              <Send size={18} />
            </motion.button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function Viewers({ viewers, onOpen, onClose }: { viewers: StatusViewer[] | null; onOpen(): void; onClose(): void }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.div layout transition={SPRING} className="glass overflow-hidden rounded-[26px]">
      <button
        onClick={() => {
          setOpen(!open);
          if (open) onClose();
          else onOpen();
        }}
        className="flex w-full items-center justify-center gap-2 py-3.5 text-sm font-medium"
      >
        <Eye size={17} className="text-gold-glow" /> {viewers === null ? "…" : viewers.length} {viewers?.length === 1 ? t("view") : t("views")}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="max-h-[40dvh] overflow-y-auto px-3 pb-3 no-scrollbar">
            {viewers?.length ? (
              viewers.map((v) => (
                <div key={v.viewer_id} className="flex items-center gap-3 py-2">
                  <Avatar name={v.profile?.display_name ?? "?"} color={v.profile?.accent_color} size={38} />
                  <div>
                    <p className="text-sm font-medium">{v.profile?.display_name}</p>
                    <p className="text-xs text-white/50">{ago(v.viewed_at)}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-3 text-center text-sm text-white/50">{t("No views yet")}</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function NewStatus({ onClose }: { onClose(): void }) {
  const { refreshStatuses, toast } = useApp();
  const [mode, setMode] = useState<"text" | "media">("text");
  const [text, setText] = useState("");
  const [bg, setBg] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [gallery, setGallery] = useState(false);
  // Accounts Center: a text status can also go out as a post on linked apps.
  const [targets, setTargets] = useState<ShareTarget[]>([]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rememberedPicks()));
  useEffect(() => void loadShareTargets().then(setTargets), []);
  const shareTo = targets.filter((x) => !x.blocked && picked.has(targetKey(x)));

  const pick = (f?: File) => {
    if (!f) return;
    if (/^(image|video)\//.test(f.type)) {
      setFile(f);
      setPreview(URL.createObjectURL(f));
      setMode("media");
    } else toast(t("Pick a photo or video"));
  };

  const post = async () => {
    setBusy(true);
    try {
      if (mode === "text") {
        const id = await backend.postStatus({ kind: "text", body: text.trim(), bg_gradient: STATUS_GRADIENTS[bg] });
        rememberPicks([...picked]);
        if (id && shareTo.length) {
          const res = await crosspost(id, shareTo);
          const done = [...new Set(res.filter((r) => r.ok).map((r) => r.app_label))];
          const bad = res.filter((r) => !r.ok).map((r) => `${r.app_label}: ${r.error}`);
          if (done.length) toast(t("Also posted to {places}", { places: done.join(", ") }));
          if (bad.length) toast(t("Not shared to {places}", { places: bad.join("; ") }));
        }
      }
      else if (file) await backend.postStatus({ kind: file.type.startsWith("video") ? "video" : "photo", file, body: text.trim() || undefined });
      refreshStatuses();
      toast(t("Status posted · visible for 24h"));
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      className="theme-dark fixed inset-0 z-[60] flex flex-col"
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 40 }}
      transition={SOFT}
      style={{ background: mode === "text" ? STATUS_GRADIENTS[bg] : "#000" }}
    >
      <div className="safe-top flex items-center justify-between p-3">
        <button onClick={onClose} className="glass grid h-11 w-11 place-items-center rounded-full" aria-label={t("Close")}>
          <X size={20} />
        </button>
        <div className="glass flex gap-1 rounded-full p-1">
          <button onClick={() => setMode("text")} className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm ${mode === "text" ? "bg-white/15" : ""}`}>
            <Type size={16} />
            {t("Text")}
          </button>
          <button onClick={() => (hasGallery() ? setGallery(true) : picker.current?.click())} className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm ${mode === "media" ? "bg-white/15" : ""}`}>
            <Camera size={16} />
            {t("Photo/Video")}
          </button>
        </div>
        {mode === "text" ? (
          <button onClick={() => setBg((bg + 1) % STATUS_GRADIENTS.length)} className="glass grid h-11 w-11 place-items-center rounded-full" aria-label={t("Change colour")}>
            <Palette size={19} />
          </button>
        ) : (
          <span className="w-11" />
        )}
        <input ref={picker} type="file" accept="image/*,video/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <GallerySheet open={gallery} onClose={() => setGallery(false)} onPick={pick} maxBytes={50 * 1024 * 1024} />
      </div>
      <div className="relative grid flex-1 place-items-center px-6">
        {mode === "text" ? (
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={700}
            placeholder={t("Type a status")}
            className="w-full resize-none bg-transparent text-center text-[1.875rem] font-bold leading-tight placeholder:text-white/50"
            rows={5}
          />
        ) : (
          preview &&
          (file?.type.startsWith("video") ? (
            <video src={preview} autoPlay loop muted playsInline className="max-h-[70dvh] rounded-3xl" />
          ) : (
            <img src={preview} alt="" className="max-h-[70dvh] rounded-3xl object-contain" />
          ))
        )}
      </div>
      {mode === "text" && targets.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 text-xs">
          <span className="text-white/60">{t("Also post to")}</span>
          {targets.map((x) => {
            const on = !x.blocked && picked.has(targetKey(x));
            return (
              <button key={targetKey(x)} type="button" disabled={!!x.blocked} aria-pressed={on} title={x.blocked ?? undefined}
                onClick={() => setPicked((cur) => { const n = new Set(cur); const k = targetKey(x); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                className={`glass rounded-full px-3 py-1.5 disabled:opacity-40 ${on ? "bg-white/25 font-semibold" : ""}`}>
                {on ? "✓ " : ""}{x.app_label}{x.handle ? ` @${x.handle}` : ""}
              </button>
            );
          })}
        </div>
      )}
      <div className="safe-bottom flex items-center gap-2 p-3">
        {mode === "media" && (
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("Add a caption…")}
            className="glass h-12 flex-1 rounded-full px-5 placeholder:text-white/45"
          />
        )}
        <Button className={mode === "text" ? "ml-auto" : ""} disabled={busy || (mode === "text" ? !text.trim() : !file)} onClick={() => void post()}>
          {busy ? (
            <Spinner />
          ) : (
            <span className="flex items-center gap-2">
              {t("Post")} <Send size={16} />
            </span>
          )}
        </Button>
      </div>
    </motion.div>
  );
}
