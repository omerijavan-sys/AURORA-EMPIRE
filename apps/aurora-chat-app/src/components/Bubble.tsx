// One message on screen (swipe right to reply, hold for the menu), the long-press menu and small text helpers.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { Check, CheckCheck, Clock, Copy, FileText, Forward, Pencil, Pin, PinOff, Reply, Star, StarOff, Timer, Trash, Languages } from "lucide-react";
import { backend } from "../lib/backend";
import { preview } from "../lib/preview";
import type { LinkPreview, Member, Message } from "../lib/types";
import { fileSize, QUICK_REACTIONS, timeOf } from "../lib/util";
import { SPRING, Spinner } from "./ui";
import { VoiceNote } from "./VoiceNote";
import { ContactCard, isCard, LocationCard, PollCard } from "./Cards";
import { t } from "../lib/i18n";

export function Bubble({
  m, mine, grouped, isGroup, senderName, senderColor, reply, replyName, others, onReply, onMenu, highlight, flash, onOpenOnce, members, onVote,
}: {
  m: Message; mine: boolean; grouped: boolean; isGroup: boolean; senderName: string; senderColor: string;
  reply: Message | null; replyName(id: string): string; others: Member[]; onReply(): void; onMenu(): void; highlight?: string;
  flash?: boolean; onOpenOnce?: () => void; members?: Member[]; onVote?: (option: number, on: boolean) => void;
}) {
  const x = useMotionValue(0);
  const hintOpacity = useTransform(x, [0, 60], [0, 1]);
  const hintScale = useTransform(x, [0, 60], [0.4, 1]);
  const hold = useRef<number | undefined>(undefined);
  const once = !!m.media_meta.view_once;
  // View-once media is only fetched when someone taps to open it.
  const url = useMediaUrl(m, once);
  const read = mine && !m.pending && others.length > 0 && others.every((o) => o.last_read_at >= m.created_at);
  const delivered = mine && !m.pending && others.length > 0 && others.every((o) => o.last_delivered_at >= m.created_at);
  const counts = m.reactions.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.emoji]: (acc[r.emoji] ?? 0) + 1 }), {});
  const deleted = !!m.deleted_at;
  const visual = (m.kind === "image" || m.kind === "video") && !deleted && !once;

  return (
    <motion.div
      id={`msg-${m.id}`}
      layout="position"
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING}
      className={`relative flex ${mine ? "justify-end" : "justify-start"} ${grouped ? "" : "mt-2"}`}
    >
      <motion.div
        style={{ opacity: hintOpacity, scale: hintScale }}
        className="absolute left-0 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-full bg-white/10"
      >
        <Reply size={16} className="text-gold-glow" />
      </motion.div>
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0, right: 0.5 }}
        dragSnapToOrigin
        style={{ x }}
        onDragEnd={(_, info) => {
          if (info.offset.x > 55) {
            navigator.vibrate?.(8);
            onReply();
          }
        }}
        onPointerDown={() => {
          hold.current = window.setTimeout(onMenu, 450);
        }}
        onPointerUp={() => clearTimeout(hold.current)}
        onPointerLeave={() => clearTimeout(hold.current)}
        onPointerCancel={() => clearTimeout(hold.current)}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu();
        }}
        className={`relative max-w-[82%] select-none md:max-w-[68%] ${mine ? "bubble-out" : "bubble-in"} ${
          visual ? "p-1" : m.kind === "audio" && !deleted ? "px-3 pb-5 pt-2" : "px-3 pb-1.5 pt-2"
        } rounded-[20px] ${grouped ? "" : mine ? "rounded-br-md" : "rounded-bl-md"} ${Object.keys(counts).length ? "mb-3" : ""} ${
          flash ? "ring-2 ring-gold-glow/80" : ""
        } transition-shadow`}
      >
        {isGroup && !mine && !grouped && (
          <p className={`text-[0.78125rem] font-semibold ${visual ? "px-2 pt-1" : ""}`} style={{ color: senderColor }}>
            {senderName}
          </p>
        )}
        {m.media_meta.forwarded && !deleted && (
          <p className={`flex items-center gap-1 text-[0.71875rem] italic text-white/50 ${visual ? "px-2 pt-1" : ""}`}>
            <Forward size={12} /> {t("Forwarded")}
          </p>
        )}
        {reply && (
          <div className={`mb-1 rounded-xl border-l-[3px] bg-black/20 px-2.5 py-1 ${visual ? "mx-1 mt-1" : ""}`} style={{ borderColor: mine ? "#f5c66b" : "#ff4d64" }}>
            <p className="text-[0.75rem] font-semibold" style={{ color: mine ? "#f5c66b" : "#ff4d64" }}>
              {replyName(reply.sender_id)}
            </p>
            <p className="line-clamp-2 text-[0.78125rem] text-white/60">{reply.deleted_at ? t("Deleted message") : preview(reply)}</p>
          </div>
        )}
        {deleted ? (
          <p className="text-[0.90625rem] italic text-white/45">🚫 {t("This message was deleted")}</p>
        ) : m.unreadable && m.kind === "text" ? (
          <p className="text-[0.90625rem] italic text-white/45">
            🔒 {t("Encrypted for another device. It can't be read here.")}
            <span className={`inline-block ${mine ? "w-[84px]" : "w-[64px]"}`} />
          </p>
        ) : (
          <>
            {once && (m.kind === "image" || m.kind === "video") && (
              <button
                onClick={() => !mine && !m.opened && !m.pending && onOpenOnce?.()}
                disabled={mine || m.opened || m.pending}
                className="mb-1 flex min-w-[180px] items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2.5 text-left"
              >
                <span className={`grid h-8 w-8 place-items-center rounded-full border-2 border-dashed text-[0.8125rem] font-bold ${m.opened ? "border-white/30 text-white/40" : "border-gold-glow text-gold-glow"}`}>1</span>
                <span className="text-[0.875rem]">
                  {m.kind === "image" ? t("Photo") : t("Video")}
                  <span className="block text-[0.71875rem] text-white/50">
                    {mine ? (m.opened ? t("Opened") : t("View once")) : m.opened ? t("Opened") : t("Tap to view once")}
                  </span>
                </span>
              </button>
            )}
            {m.kind === "image" && !once &&
              (url ? <img src={url} alt={m.media_meta.name ?? ""} className="max-h-[340px] w-full rounded-[16px] object-cover" draggable={false} /> : <MediaWait />)}
            {m.kind === "video" && !once && (url ? <video src={url} controls playsInline className="max-h-[340px] w-full rounded-[16px]" /> : <MediaWait />)}
            {m.kind === "audio" && <VoiceNote src={url} duration={m.media_meta.duration} waveform={m.media_meta.waveform} mine={mine} />}
            {m.kind === "document" && (
              <a href={url} download={m.media_meta.name} target="_blank" rel="noreferrer" className="flex min-w-[200px] items-center gap-3 rounded-xl bg-black/20 p-2.5">
                <FileText size={28} className="shrink-0 text-gold-glow" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{m.media_meta.name ?? "Document"}</p>
                  <p className="text-xs text-white/50">{fileSize(m.media_meta.size)}</p>
                </div>
              </a>
            )}
            {m.media_meta.poll && <PollCard m={m} members={members ?? others} onVote={(o, on) => onVote?.(o, on)} />}
            {m.media_meta.location && <LocationCard m={m} />}
            {m.media_meta.contact && <ContactCard m={m} />}
            {(m.media_meta.poll || m.media_meta.contact) && <span className={`inline-block h-3 ${mine ? "w-[84px]" : "w-[64px]"}`} />}
            {m.media_meta.link && m.kind === "text" && <LinkCard link={m.media_meta.link} />}
            {m.media_meta.sticker && m.body && <p className="text-6xl leading-tight">{m.body}</p>}
            {m.body && !isCard(m) && !m.media_meta.sticker && (m.kind === "text" || m.kind === "image" || m.kind === "video" || m.kind === "document") && (
              <p className={`whitespace-pre-wrap break-words text-[0.9375rem] leading-[21px] ${visual ? "px-2 pt-1.5" : ""}`}>
                {highlight ? <MarkAll text={m.body} q={highlight} /> : linkify(m.body)}
                <span className={`inline-block ${mine ? "w-[84px]" : "w-[64px]"} ${m.edited_at ? "ml-10" : ""} ${m.starred || m.expires_at ? "ml-4" : ""}`} />
              </p>
            )}
          </>
        )}
        <span
          className={`absolute bottom-1 right-2.5 flex items-center gap-1 text-[0.65625rem] ${
            visual && !m.body ? "rounded-full bg-black/40 px-1.5 py-0.5 text-white/85" : "text-white/50"
          }`}
        >
          {m.starred && !deleted && <Star size={11} className="fill-current" aria-label={t("Starred")} />}
          {m.expires_at && !deleted && <Timer size={11} aria-label={t("Disappearing message")} />}
          {m.edited_at && !deleted && <span className="italic">{t("edited")}</span>}
          {timeOf(m.created_at)}
          {mine &&
            (m.pending ? (
              <Clock size={12} />
            ) : read ? (
              <CheckCheck size={15} className="text-gold-glow drop-shadow-[0_0_4px_rgba(245,198,107,.9)]" />
            ) : delivered ? (
              <CheckCheck size={15} />
            ) : (
              <Check size={15} />
            ))}
        </span>
        {Object.keys(counts).length > 0 && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={SPRING}
            className={`glass absolute -bottom-3.5 ${mine ? "right-24" : "left-3"} flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[0.8125rem]`}
          >
            {Object.entries(counts).map(([emoji, n]) => (
              <span key={emoji}>
                {emoji}
                {n > 1 && <span className="ml-0.5 text-[0.625rem] text-white/70">{n}</span>}
              </span>
            ))}
          </motion.div>
        )}
      </motion.div>
    </motion.div>
  );
}

export function MessageMenu({
  m, mine, myReaction, onClose, onReact, onReply, onCopy, onDelete, onEdit, onForward, onDeleteForMe, starred, onStar, pinned, onPin, onTranslate, onTranscribe,
}: {
  m: Message | null; mine: boolean; myReaction?: string; onClose(): void; onReact(e: string): void; onReply(): void; onCopy(): void; onDelete(): void;
  onEdit?: () => void; onForward?: () => void; onDeleteForMe?: () => void;
  starred?: boolean; onStar?: () => void; pinned?: boolean; onPin?: () => void;
  onTranslate?: () => void; onTranscribe?: () => void;
}) {
  return (
    <AnimatePresence>
      {m && !m.deleted_at && (
        <motion.div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/55 backdrop-blur-md" onClick={onClose} />
          <motion.div initial={{ scale: 0.7, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0 }} transition={SPRING} className="glass relative flex gap-1 rounded-full p-1.5">
            {QUICK_REACTIONS.map((e, i) => (
              <motion.button
                key={e}
                initial={{ scale: 0, y: 10 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ ...SPRING, delay: i * 0.03 }}
                whileHover={{ scale: 1.3, y: -4 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => onReact(e)}
                className={`grid h-11 w-11 place-items-center rounded-full text-[1.625rem] ${myReaction === e ? "bg-white/20" : ""}`}
              >
                {e}
              </motion.button>
            ))}
          </motion.div>
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={SPRING}
            className={`relative max-w-[86%] rounded-[20px] px-3.5 py-2 ${mine ? "bubble-out" : "bubble-in"}`}
          >
            <p className="line-clamp-6 text-[0.9375rem]">{preview(m)}</p>
          </motion.div>
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: -10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            className="glass relative w-56 overflow-hidden rounded-[22px]"
          >
            <MenuItem icon={<Reply size={18} />} label={t("Reply")} onClick={onReply} />
            {onForward && !m.pending && <MenuItem icon={<Forward size={18} />} label={t("Forward")} onClick={onForward} />}
            {m.body && <MenuItem icon={<Copy size={18} />} label={t("Copy")} onClick={onCopy} />}
            {onStar && !m.pending && <MenuItem icon={starred ? <StarOff size={18} /> : <Star size={18} />} label={starred ? t("Unstar") : t("Star")} onClick={onStar} />}
            {onPin && !m.pending && <MenuItem icon={pinned ? <PinOff size={18} /> : <Pin size={18} />} label={pinned ? t("Unpin") : t("Pin")} onClick={onPin} />}
            {onTranslate && <MenuItem icon={<Languages size={18} />} label={t("Translate")} onClick={onTranslate} />}
            {onTranscribe && <MenuItem icon={<Languages size={18} />} label={t("Write it out")} onClick={onTranscribe} />}
            {onEdit && <MenuItem icon={<Pencil size={18} />} label={t("Edit")} onClick={onEdit} />}
            {onDeleteForMe && !m.pending && <MenuItem icon={<Trash size={18} />} label={t("Delete for me")} onClick={onDeleteForMe} danger />}
            {mine && <MenuItem icon={<Trash size={18} />} label={t("Delete for everyone")} onClick={onDelete} danger />}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MenuItem({ icon, label, onClick, danger }: { icon: ReactNode; label: string; onClick(): void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center justify-between border-b border-white/[0.06] px-4 py-3 text-left text-[0.9375rem] last:border-0 hover:bg-white/[0.06] ${danger ? "text-red-300" : ""}`}
    >
      {label}
      {icon}
    </button>
  );
}

function MediaWait() {
  return (
    <div className="grid h-48 w-60 place-items-center rounded-[16px] bg-white/5">
      <Spinner />
    </div>
  );
}

/** The local preview while sending, otherwise a signed URL from storage. */
export function useMediaUrl(m: Message, skip = false): string | undefined {
  const [url, setUrl] = useState(m.localUrl);
  useEffect(() => {
    if (m.localUrl) {
      setUrl(m.localUrl);
      return;
    }
    if (skip || !m.media_path || m.media_path === "pending" || m.media_path === "local") return;
    let live = true;
    backend.mediaUrl("chat-media", m.media_path).then((u) => live && setUrl(u)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [m.localUrl, m.media_path, skip]);
  return url;
}

/** The card under a message with a link: picture, site, title and description. */
function LinkCard({ link }: { link: LinkPreview }) {
  return (
    <a href={link.url} target="_blank" rel="noreferrer" className="mb-1 flex max-w-[320px] gap-2.5 overflow-hidden rounded-xl bg-black/25 p-2">
      {link.image && <img src={link.image} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
      <span className="min-w-0">
        {link.site && <span className="block truncate text-[0.6875rem] uppercase tracking-wide text-white/45">{link.site}</span>}
        <span className="line-clamp-2 text-[0.84375rem] font-semibold leading-snug">{link.title}</span>
        {link.description && <span className="line-clamp-2 text-[0.75rem] text-white/55">{link.description}</span>}
      </span>
    </a>
  );
}

/** Links become tappable and @mentions are highlighted. */
function linkify(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s]+|(?<![\w@])@[a-z0-9_]{2,30})/gi).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className="text-gold-glow underline underline-offset-2">
        {part}
      </a>
    ) : /^@[a-z0-9_]{2,30}$/i.test(part) ? (
      <span key={i} className="font-semibold text-gold-glow">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function MarkAll({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === q.toLowerCase() ? (
          <mark key={i} className="rounded bg-gold/40 text-white">
            {p}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

/** Aurora's answers: lines, with **bold**. */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {text.split("\n").map((line, i) => (
        <p key={i} className={line.trim() ? "" : "h-2"}>
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith("**") ? (
              <strong key={j} className="font-semibold text-white">
                {part.slice(2, -2)}
              </strong>
            ) : (
              part
            ),
          )}
        </p>
      ))}
    </div>
  );
}
