// An open chat: header with calls and search, Aurora summary for groups, messages, typing dots and the composer.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowLeft, Ban, Phone, Search, Sparkles, Video, X } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, useApp } from "../lib/ctx";
import type { Conversation, Member, Message, SendInput } from "../lib/types";
import { dayLabel, lastSeen, uuid } from "../lib/util";
import { Avatar, IconButton, SOFT, SPRING, Spinner } from "../components/ui";
import { Bubble, MessageMenu, RichText } from "../components/Bubble";
import { Composer } from "../components/Composer";
import { ChatInfo } from "../components/ChatInfo";
import { EditSheet, ForwardSheet, canEdit } from "../components/MessageSheets";

export function ChatScreen({ conv, onBack }: { conv: Conversation; onBack(): void }) {
  const { me, online, startCall, toast, refresh, blocked, refreshBlocked } = useApp();
  const face = chatFace(conv, me.id);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<Member[]>(conv.members);
  const [typing, setTyping] = useState<Set<string>>(new Set());
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [menu, setMenu] = useState<Message | null>(null);
  const [info, setInfo] = useState(false);
  const [e2e, setE2e] = useState(false);
  useEffect(() => {
    setE2e(false);
    if (!conv.is_group) void backend.encryptedChat(conv.id).then(setE2e);
  }, [conv.id, conv.is_group]);
  const [editing, setEditing] = useState<Message | null>(null);
  const [forwarding, setForwarding] = useState<Message | null>(null);
  const [unreadAtOpen] = useState(conv.unread ?? 0);
  const [summary, setSummary] = useState<string | null>(null);
  const [summarising, setSummarising] = useState(false);
  const [smart, setSmart] = useState<string[]>([]);
  const [search, setSearch] = useState<string | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  const room = useRef<ReturnType<typeof backend.joinConversation> | null>(null);
  const typingTimers = useRef(new Map<string, number>());

  useEffect(() => {
    setMembers(conv.members);
  }, [conv.members]);

  const toBottom = useCallback((smooth = true) => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void backend.listMessages(conv.id).then((rows) => {
      if (!live) return;
      setMessages(rows);
      setLoading(false);
      requestAnimationFrame(() => toBottom(false));
      void backend.markRead(conv.id).then(refresh);
    });
    const dropTyping = (id: string) =>
      setTyping((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    room.current = backend.joinConversation(conv.id, {
      onMessage: (m) => {
        setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
        if (m.sender_id !== me.id) dropTyping(m.sender_id);
      },
      onMessageUpdate: (m) => setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, ...m, reactions: x.reactions } : x))),
      onReactions: (id, reactions) => setMessages((list) => list.map((x) => (x.id === id ? { ...x, reactions } : x))),
      onTyping: (id, on) => {
        setTyping((s) => {
          const n = new Set(s);
          if (on) n.add(id);
          else n.delete(id);
          return n;
        });
        clearTimeout(typingTimers.current.get(id));
        if (on) typingTimers.current.set(id, window.setTimeout(() => dropTyping(id), 6000));
      },
      onReceipts: setMembers,
    });
    return () => {
      live = false;
      room.current?.leave();
      room.current = null;
    };
  }, [conv.id, me.id, refresh, toBottom]);

  useLayoutEffect(() => {
    if (atEnd) toBottom(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, typing.size]);

  // Suggest replies when someone else sent the last message.
  const lastReal = [...messages].reverse().find((m) => m.kind !== "system");
  useEffect(() => {
    setSmart([]);
    // The server can't read encrypted chats, so it can't suggest replies there.
    if (!lastReal || lastReal.sender_id === me.id || lastReal.pending || lastReal.encrypted) return;
    const t = setTimeout(() => {
      backend.ai({ mode: "smart_replies", conversation_id: conv.id }).then((r) => setSmart(r.replies ?? [])).catch(() => setSmart([]));
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastReal?.id]);

  const send = useCallback(
    async (input: SendInput) => {
      const tmp = "tmp-" + uuid();
      const local: Message = {
        id: tmp,
        conversation_id: conv.id,
        sender_id: me.id,
        kind: input.kind,
        body: input.body ?? null,
        media_path: input.file ? "pending" : null,
        media_meta: input.meta ?? {},
        reply_to_id: input.reply_to_id ?? null,
        created_at: new Date().toISOString(),
        reactions: [],
        pending: true,
        localUrl: input.file ? URL.createObjectURL(input.file) : undefined,
      };
      setMessages((l) => [...l, local]);
      setReplyTo(null);
      setSmart([]);
      setAtEnd(true);
      try {
        const saved = await backend.sendMessage(conv.id, input);
        setMessages((l) => {
          const rest = l.filter((x) => x.id !== tmp);
          // The realtime copy may have arrived first.
          return rest.some((x) => x.id === saved.id)
            ? rest.map((x) => (x.id === saved.id ? { ...x, localUrl: local.localUrl } : x))
            : l.map((x) => (x.id === tmp ? { ...saved, localUrl: local.localUrl } : x));
        });
        refresh();
      } catch (e) {
        setMessages((l) => l.filter((x) => x.id !== tmp));
        toast((e as Error).message || "Message failed to send");
      }
    },
    [conv.id, me.id, refresh, toast],
  );

  const summarise = async () => {
    setSummarising(true);
    try {
      const r = await backend.ai({ mode: "summarize", conversation_id: conv.id });
      setSummary(r.text ?? "Nothing to summarise.");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSummarising(false);
    }
  };

  const nameOf = (id: string) => (id === me.id ? "You" : (members.find((m) => m.user_id === id)?.profile?.display_name ?? "Someone"));
  const colorOf = (id: string) => members.find((m) => m.user_id === id)?.profile?.accent_color ?? "#d4a24c";
  const others = members.filter((m) => m.user_id !== me.id);
  const typers = [...typing].filter((id) => id !== me.id);
  const subtitle = typers.length
    ? conv.is_group
      ? `${typers.map((id) => nameOf(id).split(" ")[0]).join(", ")} typing…`
      : "typing…"
    : conv.is_group
      ? others.map((m) => m.profile?.display_name.split(" ")[0]).join(", ")
      : face.other && online.has(face.other.id)
        ? "online"
        : face.other && !face.other.hide_last_seen
          ? lastSeen(face.other.last_seen)
          : "";

  const shown = useMemo(() => {
    if (!search) return messages;
    const q = search.toLowerCase();
    return messages.filter((m) => (m.body ?? "").toLowerCase().includes(q));
  }, [messages, search]);

  return (
    <div className="relative flex h-full flex-col">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{ backgroundImage: `radial-gradient(${face.color} 1px, transparent 1.5px)`, backgroundSize: "22px 22px" }}
      />
      <div className="safe-top absolute inset-x-0 top-0 z-20 px-2.5 pt-2.5">
        <motion.div layout transition={SPRING} className="glass flex h-[60px] items-center gap-1 rounded-[26px] pl-1 pr-1.5">
          {search === null ? (
            <>
              <IconButton label="Back" onClick={onBack} className="md:hidden">
                <ArrowLeft size={21} />
              </IconButton>
              <button onClick={() => setInfo(true)} aria-label="Chat info" className="ml-1 flex min-w-0 flex-1 items-center gap-2.5 text-left">
                <Avatar name={face.name} color={face.color} size={40} group={conv.is_group} src={face.avatar} online={!!face.other && online.has(face.other.id)} />
                <div className="min-w-0">
                  <p className="truncate font-semibold leading-tight">{face.name}</p>
                  <AnimatePresence mode="wait">
                    <motion.p
                      key={subtitle}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      className={`truncate text-xs ${typers.length ? "text-gold-glow" : subtitle === "online" ? "text-emerald-300" : "text-white/50"}`}
                    >
                      {subtitle}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </button>
              <IconButton label="Search in chat" onClick={() => setSearch("")}>
                <Search size={19} />
              </IconButton>
              <IconButton label="Video call" onClick={() => void startCall(conv, true)} glow="gold">
                <Video size={21} />
              </IconButton>
              <IconButton label="Voice call" onClick={() => void startCall(conv, false)} glow="crimson">
                <Phone size={19} />
              </IconButton>
            </>
          ) : (
            <>
              <Search size={18} className="ml-3 text-white/45" />
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search this chat" className="h-10 flex-1 bg-transparent px-2" />
              <span className="text-xs text-white/40">{search ? `${shown.length} found` : ""}</span>
              <IconButton label="Close search" onClick={() => setSearch(null)}>
                <X size={19} />
              </IconButton>
            </>
          )}
        </motion.div>
        <AnimatePresence>
          {conv.is_group && (unreadAtOpen > 0 || messages.length > 8) && !summary && search === null && (
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={SPRING}
              className="mt-2 flex justify-center"
            >
              <motion.button
                whileTap={{ scale: 0.94 }}
                onClick={() => void summarise()}
                disabled={summarising}
                className="glass flex items-center gap-2 rounded-full border-gold/30 px-4 py-2 text-[13px] font-semibold shadow-[0_0_24px_-4px_rgba(245,198,107,.55)]"
              >
                {summarising ? <Spinner size={14} /> : <Sparkles size={15} className="text-gold-glow drop-shadow-[0_0_6px_rgba(245,198,107,.9)]" />}
                {unreadAtOpen > 0 ? `Summarize ${unreadAtOpen} unread` : "Summarize recent"}
              </motion.button>
            </motion.div>
          )}
          {summary && (
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={SOFT}
              className="glass mt-2 max-h-[45dvh] overflow-y-auto rounded-[24px] border-gold/25 p-4 no-scrollbar"
            >
              <div className="mb-2 flex items-center gap-2">
                <Sparkles size={16} className="text-gold-glow" />
                <span className="flex-1 text-sm font-semibold">Aurora summary</span>
                <button onClick={() => setSummary(null)} className="grid h-7 w-7 place-items-center rounded-full hover:bg-white/10" aria-label="Close summary">
                  <X size={15} />
                </button>
              </div>
              <RichText text={summary} className="text-[13.5px] leading-relaxed text-white/80" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
        }}
        className="relative flex-1 overflow-y-auto px-3 pb-3 pt-[92px] no-scrollbar"
      >
        {loading ? (
          <div className="grid h-full place-items-center">
            <Spinner size={24} />
          </div>
        ) : (
          <div className="mx-auto flex max-w-[760px] flex-col gap-[3px]">
            <div className="mx-auto my-3 flex items-center gap-1.5 rounded-xl bg-gold/10 px-3 py-1.5 text-center text-[11px] text-gold/90">
              {e2e
                ? "🔒 Messages are end-to-end encrypted. No one outside this chat, not even Aurora, can read them."
                : "🔒 Messages are protected by row-level security — only members of this chat can read them."}
            </div>
            {shown.map((m, i) => {
              const prev = shown[i - 1];
              const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
              const grouped =
                !newDay && !!prev && prev.sender_id === m.sender_id && prev.kind !== "system" && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 12e4;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="sticky top-0 z-10 mx-auto my-2">
                      <span className="glass-soft rounded-full px-3 py-1 text-[11px] font-medium text-white/65">{dayLabel(m.created_at)}</span>
                    </div>
                  )}
                  {m.kind === "system" ? (
                    <p className="mx-auto my-1 rounded-full bg-white/[0.05] px-3 py-1 text-[11.5px] text-white/50">
                      {nameOf(m.sender_id)} {m.body}
                    </p>
                  ) : (
                    <Bubble
                      m={m}
                      mine={m.sender_id === me.id}
                      grouped={grouped}
                      isGroup={conv.is_group}
                      senderName={nameOf(m.sender_id)}
                      senderColor={colorOf(m.sender_id)}
                      reply={m.reply_to_id ? (messages.find((x) => x.id === m.reply_to_id) ?? null) : null}
                      replyName={nameOf}
                      others={others}
                      onReply={() => setReplyTo(m)}
                      onMenu={() => setMenu(m)}
                      highlight={search || undefined}
                    />
                  )}
                </Fragment>
              );
            })}
            <AnimatePresence>
              {typers.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={SPRING}
                  className="bubble-in mt-1 flex w-fit items-center gap-1 rounded-[20px] rounded-bl-md px-4 py-3"
                >
                  {[0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      className="h-2 w-2 rounded-full bg-gold-glow shadow-[0_0_6px_rgba(245,198,107,.9)]"
                      animate={{ y: [0, -4, 0], opacity: [0.5, 1, 0.5] }}
                      transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
                    />
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
      <AnimatePresence>
        {!atEnd && (
          <motion.button
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            transition={SPRING}
            onClick={() => toBottom()}
            className="glass absolute bottom-24 right-4 z-20 grid h-11 w-11 place-items-center rounded-full"
            aria-label="Scroll to latest"
          >
            <ArrowDown size={20} />
          </motion.button>
        )}
      </AnimatePresence>
      {face.other && blocked.has(face.other.id) ? (
        <div className="safe-bottom px-2.5 pb-2.5">
          <button
            onClick={() =>
              void backend
                .unblock(face.other!.id)
                .then(() => {
                  refreshBlocked();
                  toast(`${face.other!.display_name} unblocked`);
                })
                .catch((e: Error) => toast(e.message))
            }
            className="glass flex w-full items-center justify-center gap-2 rounded-[28px] px-4 py-4 text-sm text-white/70"
          >
            <Ban size={16} className="text-red-300" />
            You blocked {face.other.display_name}. Tap to unblock.
          </button>
        </div>
      ) : (
      <Composer
        onSend={(m) => void send(m)}
        onTyping={(on) => room.current?.typing(on)}
        replyTo={replyTo}
        replyName={replyTo ? nameOf(replyTo.sender_id) : ""}
        onCancelReply={() => setReplyTo(null)}
        smartReplies={smart}
        onSmartReply={(text) => void send({ kind: "text", body: text })}
      />
      )}
      <MessageMenu
        m={menu}
        mine={menu?.sender_id === me.id}
        myReaction={menu?.reactions.find((r) => r.user_id === me.id)?.emoji}
        onClose={() => setMenu(null)}
        onReact={(emoji) => {
          if (menu) {
            const current = menu.reactions.find((r) => r.user_id === me.id)?.emoji;
            void backend.react(menu, current === emoji ? null : emoji);
            setMessages((l) =>
              l.map((x) =>
                x.id === menu.id
                  ? { ...x, reactions: [...x.reactions.filter((r) => r.user_id !== me.id), ...(current === emoji ? [] : [{ user_id: me.id, emoji }])] }
                  : x,
              ),
            );
          }
          setMenu(null);
        }}
        onReply={() => {
          setReplyTo(menu);
          setMenu(null);
        }}
        onCopy={() => {
          void navigator.clipboard?.writeText(menu?.body ?? "");
          toast("Copied");
          setMenu(null);
        }}
        onEdit={
          menu && canEdit(menu, me.id)
            ? () => {
                setEditing(menu);
                setMenu(null);
              }
            : undefined
        }
        onForward={() => {
          setForwarding(menu);
          setMenu(null);
        }}
        onDeleteForMe={() => {
          const m = menu;
          setMenu(null);
          if (!m) return;
          setMessages((l) => l.filter((x) => x.id !== m.id));
          backend.deleteForMe(m.id).catch((e: Error) => {
            setMessages((l) => (l.some((x) => x.id === m.id) ? l : [...l, m].sort((a, b) => a.created_at.localeCompare(b.created_at))));
            toast(e.message);
          });
        }}
        onDelete={() => {
          if (menu) void backend.deleteMessage(menu.id);
          setMessages((l) => l.map((x) => (x.id === menu?.id ? { ...x, deleted_at: new Date().toISOString(), body: null } : x)));
          setMenu(null);
        }}
      />
      <EditSheet m={editing} onClose={() => setEditing(null)} onSaved={(m) => setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, body: m.body, edited_at: m.edited_at } : x)))} />
      <ForwardSheet m={forwarding} onClose={() => setForwarding(null)} />
      <ChatInfo conv={conv} messages={messages} open={info} onClose={() => setInfo(false)} />
    </div>
  );
}
