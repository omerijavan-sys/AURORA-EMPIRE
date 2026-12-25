// Chats: status strip, Aurora AI shortcut, message search and the list of chats.
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, ArrowLeft, Bell, BellOff, Check, CheckCheck, Pin, Plus, QrCode, UserPlus } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, myRow, useApp } from "../lib/ctx";
import { preview } from "../lib/preview";
import type { Conversation, Message, StatusGroup } from "../lib/types";
import { shortWhen } from "../lib/util";
import { Avatar, Count, IconButton, SPRING } from "../components/ui";
import { Highlight, TabHeader } from "../components/TabHeader";
import { NewChatSheet } from "../components/NewChatSheet";
import { NewStatus, StatusViewerScreen } from "./StatusTab";
import { ChatActions } from "../components/ChatActions";
import { QrSheet } from "../components/QrSheet";
import { enablePush, pushState } from "../lib/push";
import { t } from "../lib/i18n";
import { inFolder, type Folder } from "../lib/folders";
import { VerifiedBadge } from "../components/BadgeSheet";

const PUSH_ASKED = "aurora-push-asked";

export function ChatsTab({ onAurora }: { onAurora(): void }) {
  const { me, convs, online, openChat, activeChat, statuses } = useApp();
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<Message[]>([]);
  const [newChat, setNewChat] = useState(false);
  const [viewing, setViewing] = useState<StatusGroup | null>(null);
  const [composing, setComposing] = useState(false);
  const [actions, setActions] = useState<Conversation | null>(null);
  const [archivedView, setArchivedView] = useState(false);
  const [folder, setFolder] = useState<Folder>("all");
  const [askPush, setAskPush] = useState(false);
  const { toast } = useApp();
  useEffect(() => {
    if (!localStorage.getItem(PUSH_ASKED)) void pushState().then((s) => setAskPush(s === "off"));
  }, []);
  const answerPush = async (yes: boolean) => {
    localStorage.setItem(PUSH_ASKED, "1");
    setAskPush(false);
    if (!yes) return;
    try {
      await enablePush();
      toast(t("Notifications on"));
    } catch (e) {
      toast((e as Error).message);
    }
  };

  useEffect(() => {
    if (q.trim().length < 3) {
      setHits([]);
      return;
    }
    const t = setTimeout(() => backend.searchMessages(q).then(setHits), 300);
    return () => clearTimeout(t);
  }, [q]);

  const [requestsView, setRequestsView] = useState(false);
  const [qr, setQr] = useState(false);
  const shown = useMemo(() => {
    const s = q.toLowerCase();
    // Search looks in every chat; otherwise show the inbox or the archive.
    // Requests to you have their own list; ones you declined, and empty ones, stay out of sight.
    const inbox = convs.filter((c) => (c.pending_for === me.id) === requestsView && !(c.pending_for === me.id && (c.declined || !c.last)));
    if (requestsView && !s) return inbox;
    const list = s
      ? convs.filter((c) => chatFace(c, me.id).name.toLowerCase().includes(s))
      : inbox.filter((c) => !!myRow(c, me.id)?.archived === archivedView && (archivedView || inFolder(folder, c)));
    // Pinned chats stay on top, like WhatsApp.
    return [...list].sort((a, b) => Number(!!myRow(b, me.id)?.pinned) - Number(!!myRow(a, me.id)?.pinned));
  }, [q, convs, me.id, archivedView, folder, requestsView]);
  const requests = convs.filter((c) => c.pending_for === me.id && !c.declined && c.last).length;
  const archived = convs.filter((c) => myRow(c, me.id)?.archived);
  const archivedUnread = archived.filter((c) => (c.unread ?? 0) > 0).length;
  const mine = statuses.find((g) => g.profile.id === me.id);
  const others = statuses
    .filter((g) => g.profile.id !== me.id && g.items.length)
    .sort((a, b) => Number(a.items.every((s) => s.viewed)) - Number(b.items.every((s) => s.viewed)));

  return (
    <div className="flex h-full flex-col">
      <TabHeader
        title={t("Chats")}
        searching={searching}
        q={q}
        setQ={setQ}
        onSearch={() => {
          setSearching(!searching);
          setQ("");
        }}
        action={
          <>
            <IconButton label={t("QR code")} onClick={() => setQr(true)}>
              <QrCode size={20} />
            </IconButton>
            <IconButton label={t("New chat")} onClick={() => setNewChat(true)} glow="crimson">
              <Plus size={22} />
            </IconButton>
          </>
        }
      />
      <div className="flex-1 overflow-y-auto pb-28 no-scrollbar">
        {archivedView && !q && (
          <button onClick={() => setArchivedView(false)} className="mx-2 mb-1 flex items-center gap-3 rounded-2xl px-3 py-2 text-left text-white/80 hover:bg-white/5">
            <ArrowLeft size={19} />
            <span className="font-semibold">{t("Archived")}</span>
            <span className="ml-auto text-xs text-white/40">{t("Hold a chat to unarchive it")}</span>
          </button>
        )}
        {!q && !archivedView && (
          <div className="flex gap-3.5 overflow-x-auto px-4 pb-3 pt-1 no-scrollbar">
            <button onClick={() => (mine?.items.length ? setViewing(mine) : setComposing(true))} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
              <div className="relative">
                <Avatar name={me.display_name} color={me.accent_color} size={58} ring={mine?.items.length ? "seen" : undefined} />
                <span
                  className="led-crimson absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-obsidian text-snow"
                  onClick={(e) => {
                    e.stopPropagation();
                    setComposing(true);
                  }}
                >
                  <Plus size={12} strokeWidth={3} />
                </span>
              </div>
              <span className="w-full truncate text-center text-[0.6875rem] text-white/60">{t("My status")}</span>
            </button>
            {others.map((g) => (
              <motion.button
                key={g.profile.id}
                whileTap={{ scale: 0.92 }}
                transition={SPRING}
                onClick={() => setViewing(g)}
                className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
              >
                <Avatar name={g.profile.display_name} color={g.profile.accent_color} size={58} ring={g.items.every((s) => s.viewed) ? "seen" : "new"} />
                <span className="w-full truncate text-center text-[0.6875rem] text-white/75">{g.profile.display_name.split(" ")[0]}</span>
              </motion.button>
            ))}
          </div>
        )}
        {!q && !archivedView && (
          <div className="flex gap-2 overflow-x-auto px-4 pb-2 no-scrollbar" role="tablist">
            {([["all", t("All")], ["unread", t("Unread")], ["people", t("People")], ["groups", t("Groups")]] as [Folder, string][]).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={folder === id} onClick={() => setFolder(id)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-[0.8125rem] ${folder === id ? "bg-crimson font-semibold text-snow" : "glass-soft text-white/60"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="px-2">
          {askPush && !q && !archivedView && (
            <div className="glass mb-2 flex items-center gap-3 rounded-[22px] border-gold/25 px-4 py-3">
              <Bell size={20} className="shrink-0 text-gold-glow" />
              <p className="flex-1 text-[0.84375rem] text-white/80">{t("Get notified about new messages and calls.")}</p>
              <button onClick={() => void answerPush(false)} className="px-2 text-sm text-white/50">
                {t("Not now")}
              </button>
              <button onClick={() => void answerPush(true)} className="rounded-full bg-crimson px-3 py-1.5 text-sm font-semibold">
                {t("Turn on")}
              </button>
            </div>
          )}
          {!q && !archivedView && (requests > 0 || requestsView) && (
            <button onClick={() => setRequestsView(!requestsView)} className="mb-1 flex w-full items-center gap-3 rounded-[22px] px-3 py-2.5 text-left hover:bg-white/[0.04]">
              <span className="grid h-[52px] w-[52px] place-items-center text-gold-glow">{requestsView ? <ArrowLeft size={22} /> : <UserPlus size={22} />}</span>
              <span className="flex-1 font-semibold">{t("Message requests")}</span>
              {!requestsView && <span className="text-sm font-semibold text-gold-glow">{requests}</span>}
            </button>
          )}
          {!q && !archivedView && !requestsView && archived.length > 0 && (
            <button onClick={() => setArchivedView(true)} className="mb-1 flex w-full items-center gap-3 rounded-[22px] px-3 py-2.5 text-left hover:bg-white/[0.04]">
              <span className="grid h-[52px] w-[52px] place-items-center text-gold-glow">
                <Archive size={22} />
              </span>
              <span className="flex-1 font-semibold">{t("Archived")}</span>
              <span className={`text-sm ${archivedUnread ? "font-semibold text-gold-glow" : "text-white/45"}`}>{archivedUnread || archived.length}</span>
            </button>
          )}
          {!q && !archivedView && !requestsView && (
            <motion.button
              whileTap={{ scale: 0.98 }}
              transition={SPRING}
              onClick={onAurora}
              className="relative mb-1 flex w-full items-center gap-3 overflow-hidden rounded-[22px] border border-crimson/25 bg-gradient-to-r from-crimson/[0.14] via-gold/[0.06] to-transparent px-3 py-3 text-left"
            >
              <Avatar name="Aurora AI" size={52} ai />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">{t("Aurora AI")}</span>
                  <span className="rounded-full bg-gold/20 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-gold-glow">{t("Copilot")}</span>
                </div>
                <p className="truncate text-[0.84375rem] text-white/55">{t("Ask anything · draft replies · summarise groups")}</p>
              </div>
              <Pin size={14} className="rotate-45 text-gold/70" />
            </motion.button>
          )}
          {hits.length > 0 && (
            <div className="mb-2">
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-white/40">{t("Messages")}</p>
              {hits.map((m) => {
                const c = convs.find((x) => x.id === m.conversation_id);
                if (!c) return null;
                return (
                  <button key={m.id} onClick={() => openChat(c.id)} className="flex w-full flex-col rounded-2xl px-3 py-2 text-left hover:bg-white/5">
                    <span className="text-sm font-medium">
                      {chatFace(c, me.id).name} <span className="text-xs text-white/40">· {shortWhen(m.created_at)}</span>
                    </span>
                    <span className="truncate text-[0.8125rem] text-white/60">
                      <Highlight text={m.body ?? ""} q={q} />
                    </span>
                  </button>
                );
              })}
              <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-white/40">{t("Chats")}</p>
            </div>
          )}
          <AnimatePresence initial={false}>
            {shown.map((c) => (
              <ChatRow key={c.id} c={c} active={c.id === activeChat} online={online} onOpen={() => openChat(c.id)} onActions={() => setActions(c)} />
            ))}
          </AnimatePresence>
          {!shown.length && <p className="px-4 py-10 text-center text-sm text-white/40">{q ? t("No chats match.") : archivedView ? t("No archived chats.") : t("No chats yet — tap + to start one.")}</p>}
        </div>
      </div>
      <QrSheet open={qr} onClose={() => setQr(false)} />
      <NewChatSheet open={newChat} onClose={() => setNewChat(false)} />
      <ChatActions c={actions} onClose={() => setActions(null)} />
      <AnimatePresence>{viewing && <StatusViewerScreen group={viewing} onClose={() => setViewing(null)} />}</AnimatePresence>
      <AnimatePresence>{composing && <NewStatus onClose={() => setComposing(false)} />}</AnimatePresence>
    </div>
  );
}

function ChatRow({ c, active, online, onOpen, onActions }: { c: Conversation; active: boolean; online: Set<string>; onOpen(): void; onActions(): void }) {
  const { me } = useApp();
  const flags = myRow(c, me.id);
  const hold = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const face = chatFace(c, me.id);
  const last = c.last;
  const mine = last?.sender_id === me.id && last.kind !== "system";
  const others = c.members.filter((m) => m.user_id !== me.id);
  const read = mine && others.length > 0 && others.every((m) => m.last_read_at >= last!.created_at);
  const delivered = mine && others.length > 0 && others.every((m) => m.last_delivered_at >= last!.created_at);
  const who =
    c.is_group && last && !mine && last.kind !== "system"
      ? c.members.find((m) => m.user_id === last.sender_id)?.profile?.display_name.split(" ")[0]
      : null;
  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={SPRING}
      whileTap={{ scale: 0.98 }}
      onClick={() => {
        if (held.current) held.current = false;
        else onOpen();
      }}
      onPointerDown={() => {
        held.current = false;
        hold.current = window.setTimeout(() => {
          held.current = true;
          navigator.vibrate?.(10);
          onActions();
        }, 500);
      }}
      onPointerUp={() => clearTimeout(hold.current)}
      onPointerLeave={() => clearTimeout(hold.current)}
      onPointerCancel={() => clearTimeout(hold.current)}
      onContextMenu={(e) => {
        e.preventDefault();
        clearTimeout(hold.current);
        onActions();
      }}
      className={`flex w-full select-none items-center gap-3 rounded-[22px] px-3 py-2.5 text-left transition-colors ${active ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"}`}
    >
      <Avatar name={face.name} color={face.color} size={52} group={c.is_group} src={face.avatar} online={!!face.other && online.has(face.other.id)} />
      <div className="min-w-0 flex-1 border-b border-white/[0.05] pb-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1 font-semibold">
            <span className="truncate">{face.name}</span>
            <VerifiedBadge on={face.other?.is_verified} />
          </span>
          <span className={`shrink-0 text-[0.71875rem] ${c.unread ? "font-semibold text-crimson-glow text-led" : "text-white/40"}`}>{last ? shortWhen(last.created_at) : ""}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          {mine &&
            (read ? (
              <CheckCheck size={16} className="shrink-0 text-gold-glow drop-shadow-[0_0_4px_rgba(245,198,107,.8)]" />
            ) : delivered ? (
              <CheckCheck size={16} className="shrink-0 text-white/45" />
            ) : (
              <Check size={16} className="shrink-0 text-white/45" />
            ))}
          <span className="flex-1 truncate text-[0.84375rem] text-white/55">
            {who && <span className="text-white/75">{who}: </span>}
            {last?.deleted_at ? (
              <i>{t("This message was deleted")}</i>
            ) : last?.kind === "system" ? (
              `${last.sender_id === me.id ? t("You") : t("Someone")} ${last.body}`
            ) : (
              preview(last)
            )}
          </span>
          {flags?.muted && <BellOff size={14} className="shrink-0 text-white/35" aria-label={t("Muted")} />}
          {flags?.pinned && <Pin size={14} className="shrink-0 rotate-45 text-white/45" aria-label={t("Pinned")} />}
          <Count n={c.unread ?? 0} muted={flags?.muted} />
        </div>
      </div>
    </motion.button>
  );
}
