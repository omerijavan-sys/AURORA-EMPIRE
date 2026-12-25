// An open chat: header with calls and search, Aurora summary for groups, messages, typing dots and the composer.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowLeft, Ban, Phone, Pin, Search, Sparkles, Timer, Video, X } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, useApp, isAdmin } from "../lib/ctx";
import type { Conversation, Member, Message, SendInput } from "../lib/types";
import { dayLabel, lastSeen, uuid } from "../lib/util";
import { Avatar, IconButton, SOFT, SPRING, Spinner, Sheet } from "../components/ui";
import { Bubble, MessageMenu, RichText } from "../components/Bubble";
import { Composer } from "../components/Composer";
import { ChatInfo } from "../components/ChatInfo";
import { EditSheet, ForwardSheet, canEdit } from "../components/MessageSheets";
import { VerifiedBadge } from "../components/BadgeSheet";
import { ScheduleSheet } from "../components/ScheduleSheet";
import { prefs } from "../lib/prefs";
import { ViewOnceViewer } from "../components/ViewOnce";
import { cache, isOffline, outbox, SENT_EVENT, type SentDetail } from "../lib/offline";
import { preview } from "../lib/preview";
import { disappearLabel } from "../components/ChatInfo";
import { useWallpaper, wallpaperStyle } from "../lib/wallpaper";
import { t } from "../lib/i18n";

export function ChatScreen({ conv, onBack }: { conv: Conversation; onBack(): void }) {
  const { me, online, startCall, toast, refresh, openChat, blocked, refreshBlocked } = useApp();
  const face = chatFace(conv, me.id);
  const answer = async (accept: boolean) => {
    try {
      await backend.answerRequest(conv.id, accept);
      refresh();
      if (accept) void backend.markRead(conv.id);
      else openChat(null);
    } catch (e) {
      toast((e as Error).message);
    }
  };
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
  const [pins, setPins] = useState<string[]>([]);
  const [pinAt, setPinAt] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Message | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const wallpaper = useWallpaper(conv.id);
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

  const loadPins = useCallback(() => {
    void backend.listPins(conv.id).then(setPins);
  }, [conv.id]);

  useEffect(() => {
    let live = true;
    // Show what this device already has, then what the server says, then anything still waiting to send.
    const saved = cache.messages(conv.id);
    setMessages(saved ?? []);
    setLoading(!saved);
    setPins([]);
    setPinAt(0);
    const queued = () =>
      outbox.list(conv.id).then((q) =>
        q.map<Message>((x) => ({
          id: x.id, conversation_id: x.conv, sender_id: me.id, kind: x.input.kind, body: x.input.body ?? null,
          media_path: x.input.file ? "pending" : null, media_meta: x.input.meta ?? {}, reply_to_id: x.input.reply_to_id ?? null,
          created_at: x.created_at, reactions: [], pending: true, localUrl: x.input.file ? URL.createObjectURL(x.input.file) : undefined,
        })),
      );
    void Promise.all([backend.listMessages(conv.id).catch(() => null), queued()]).then(([rows, waiting]) => {
      if (!live) return;
      setMessages((shown) => [...(rows ?? shown.filter((m) => !m.pending)), ...waiting.filter((w) => !(rows ?? shown).some((m) => m.id === w.id))]);
      setLoading(false);
      requestAnimationFrame(() => toBottom(false));
      if (rows) void backend.markRead(conv.id).then(refresh);
      // Opened from Starred messages in Settings.
      const jump = sessionStorage.getItem("aurora-jump");
      if (jump) {
        sessionStorage.removeItem("aurora-jump");
        setTimeout(() => jumpRef.current(jump), 450);
      }
    });
    loadPins();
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
        if (m.kind === "system") {
          loadPins();
          refresh(); // the disappearing timer may have changed
        }
      },
      onPins: loadPins,
      onVotes: (id, votes) => setMessages((list) => list.map((x) => (x.id === id ? { ...x, votes } : x))),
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
  }, [conv.id, me.id, refresh, toBottom, loadPins]);

  // Keep a copy for offline use.
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => cache.saveMessages(conv.id, messages), 800);
    return () => clearTimeout(t);
  }, [conv.id, messages, loading]);

  // A queued message reached the server.
  useEffect(() => {
    const onSent = (e: Event) => {
      const { tmp, saved } = (e as CustomEvent<SentDetail>).detail;
      if (saved.conversation_id !== conv.id) return;
      setMessages((l) => {
        const local = l.find((x) => x.id === tmp);
        const rest = l.filter((x) => x.id !== tmp);
        return rest.some((x) => x.id === saved.id) ? rest : [...rest, { ...saved, localUrl: local?.localUrl }];
      });
    };
    const onFailed = (e: Event) => {
      const { tmp, error } = (e as CustomEvent<{ tmp: string; error: string }>).detail;
      setMessages((l) => l.filter((x) => x.id !== tmp));
      toast(error || t("A message couldn't be sent"));
    };
    window.addEventListener(SENT_EVENT, onSent);
    window.addEventListener(SENT_EVENT + "-failed", onFailed);
    return () => {
      window.removeEventListener(SENT_EVENT, onSent);
      window.removeEventListener(SENT_EVENT + "-failed", onFailed);
    };
  }, [conv.id, toast]);

  // Disappearing messages leave the screen when their time is up.
  useEffect(() => {
    if (!messages.some((m) => m.expires_at)) return;
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [messages]);

  const jumpRef = useRef<(id: string) => void>(() => undefined);
  const jumpTo = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return toast(t("That message isn't loaded here"));
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };
  jumpRef.current = jumpTo;

  useLayoutEffect(() => {
    if (atEnd) toBottom(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, typing.size]);

  // Suggest replies when someone else sent the last message.
  const lastReal = [...messages].reverse().find((m) => m.kind !== "system");
  useEffect(() => {
    setSmart([]);
    // The server can't read encrypted chats, so it can't suggest replies there.
    if (!prefs().smartReplies || !lastReal || lastReal.sender_id === me.id || lastReal.pending || lastReal.encrypted) return;
    const t = setTimeout(() => {
      backend.ai({ mode: "smart_replies", conversation_id: conv.id }).then((r) => setSmart(r.replies ?? [])).catch(() => setSmart([]));
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastReal?.id]);

  // Channels: in a group where only admins post, others just read.
  const [announce, setAnnounce] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [result, setResult] = useState<{ title: string; text: string } | null>(null);
  useEffect(() => {
    setAnnounce(false);
    if (conv.is_group) void backend.announceIds().then((ids) => setAnnounce(!!ids?.has(conv.id)));
  }, [conv.id, conv.is_group, info]);

  // Translate a message, or write out a voice note, with Aurora.
  const ask = async (m: Message, what: "translate" | "transcribe") => {
    setMenu(null);
    if (m.encrypted && !window.confirm(t("This chat is encrypted. This sends the message to Aurora AI. Continue?"))) return;
    const title = what === "translate" ? t("Translation") : t("Transcript");
    setResult({ title, text: t("Working…") });
    try {
      const text = what === "translate" ? await backend.translate(m.body ?? "") : await backend.transcribe(m);
      setResult({ title, text: text || t("Nothing was heard.") });
    } catch (e) {
      setResult(null);
      toast((e as Error).message);
    }
  };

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
        if (!navigator.onLine) throw new Error("offline");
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
        if (isOffline(e)) {
          // Keep it on screen with the clock; it goes out when the connection is back.
          void outbox.add({ id: tmp, conv: conv.id, input, created_at: local.created_at });
          toast(t("You're offline. The message will send when you're back online."));
          return;
        }
        setMessages((l) => l.filter((x) => x.id !== tmp));
        toast((e as Error).message || t("Message failed to send"));
      }
    },
    [conv.id, me.id, refresh, toast],
  );

  const summarise = async () => {
    // An encrypted chat is only readable here, so ask before its text goes to Aurora.
    const sealed = messages.some((m) => m.encrypted);
    if (sealed && !window.confirm(t("This chat is encrypted. To summarise it, its recent messages are sent to Aurora AI. Continue?"))) return;
    setSummarising(true);
    try {
      const r = await backend.ai({ mode: "summarize", conversation_id: conv.id });
      setSummary(r.text ?? t("Nothing to summarise."));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSummarising(false);
    }
  };

  const nameOf = (id: string) => (id === me.id ? t("You") : (members.find((m) => m.user_id === id)?.profile?.display_name ?? t("Someone")));
  const colorOf = (id: string) => members.find((m) => m.user_id === id)?.profile?.accent_color ?? "#d4a24c";
  const others = members.filter((m) => m.user_id !== me.id);
  const typers = [...typing].filter((id) => id !== me.id);
  const subtitle = typers.length
    ? conv.is_group
      ? t("{names} typing…", { names: typers.map((id) => nameOf(id).split(" ")[0]).join(", ") })
      : t("typing…")
    : conv.is_group
      ? others.map((m) => m.profile?.display_name.split(" ")[0]).join(", ")
      : face.other && online.has(face.other.id)
        ? t("online")
        : face.other && !face.other.hide_last_seen
          ? lastSeen(face.other.last_seen)
          : "";

  const shown = useMemo(() => {
    const live = messages.filter((m) => !m.expires_at || new Date(m.expires_at).getTime() > now);
    if (!search) return live;
    const q = search.toLowerCase();
    return live.filter((m) => (m.body ?? "").toLowerCase().includes(q));
  }, [messages, search, now]);
  const pinned = pins.map((id) => messages.find((m) => m.id === id)).filter((m): m is Message => !!m && !m.deleted_at);
  const pinShown = pinned[pinAt % Math.max(1, pinned.length)];

  return (
    <div className="relative flex h-full flex-col">
      <div className="pointer-events-none absolute inset-0" style={wallpaperStyle(wallpaper, face.color)} />
      <div className="safe-top absolute inset-x-0 top-0 z-20 px-2.5 pt-2.5">
        <motion.div layout transition={SPRING} className="glass flex h-[60px] items-center gap-1 rounded-[26px] pl-1 pr-1.5">
          {search === null ? (
            <>
              <IconButton label={t("Back")} onClick={onBack} className="md:hidden">
                <ArrowLeft size={21} />
              </IconButton>
              <button onClick={() => setInfo(true)} aria-label={t("Chat info")} className="ml-1 flex min-w-0 flex-1 items-center gap-2.5 text-left">
                <Avatar name={face.name} color={face.color} size={40} group={conv.is_group} src={face.avatar} online={!!face.other && online.has(face.other.id)} />
                <div className="min-w-0">
                  <p className="flex items-center gap-1 font-semibold leading-tight">
                    <span className="truncate">{face.name}</span>
                    <VerifiedBadge on={face.other?.is_verified} />
                  </p>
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
              <IconButton label={t("Search in chat")} onClick={() => setSearch("")}>
                <Search size={19} />
              </IconButton>
              <IconButton label={t("Video call")} onClick={() => void startCall(conv, true)} glow="gold">
                <Video size={21} />
              </IconButton>
              <IconButton label={t("Voice call")} onClick={() => void startCall(conv, false)} glow="crimson">
                <Phone size={19} />
              </IconButton>
            </>
          ) : (
            <>
              <Search size={18} className="ml-3 text-white/45" />
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search this chat")} className="h-10 flex-1 bg-transparent px-2" />
              <span className="text-xs text-white/40">{search ? t("{n} found", { n: shown.length }) : ""}</span>
              <IconButton label={t("Close search")} onClick={() => setSearch(null)}>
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
                className="glass flex items-center gap-2 rounded-full border-gold/30 px-4 py-2 text-[0.8125rem] font-semibold shadow-[0_0_24px_-4px_rgba(245,198,107,.55)]"
              >
                {summarising ? <Spinner size={14} /> : <Sparkles size={15} className="text-gold-glow drop-shadow-[0_0_6px_rgba(245,198,107,.9)]" />}
                {unreadAtOpen > 0 ? t("Summarize {n} unread", { n: unreadAtOpen }) : t("Summarize recent")}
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
                <span className="flex-1 text-sm font-semibold">{t("Aurora summary")}</span>
                <button onClick={() => setSummary(null)} className="grid h-7 w-7 place-items-center rounded-full hover:bg-white/10" aria-label={t("Close summary")}>
                  <X size={15} />
                </button>
              </div>
              <RichText text={summary} className="text-[0.84375rem] leading-relaxed text-white/80" />
            </motion.div>
          )}
        </AnimatePresence>
        {pinShown && search === null && (
          <button
            onClick={() => {
              jumpTo(pinShown.id);
              setPinAt((i) => i + 1);
            }}
            className="glass mt-2 flex w-full items-center gap-2.5 rounded-[20px] px-3.5 py-2 text-left"
            aria-label={t("Pinned message")}
          >
            <Pin size={15} className="shrink-0 rotate-45 text-gold-glow" />
            <div className="min-w-0 flex-1">
              <p className="text-[0.6875rem] font-semibold text-gold-glow">
                {pinned.length > 1 ? t("Pinned message {i} of {n}", { i: (pinAt % pinned.length) + 1, n: pinned.length }) : t("Pinned message")}
              </p>
              <p className="truncate text-[0.8125rem] text-white/75">{preview(pinShown)}</p>
            </div>
          </button>
        )}
      </div>
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
        }}
        className={`relative flex-1 overflow-y-auto px-3 pb-3 ${pinShown && search === null ? "pt-[150px]" : "pt-[92px]"} no-scrollbar`}
      >
        {loading ? (
          <div className="grid h-full place-items-center">
            <Spinner size={24} />
          </div>
        ) : (
          <div className="mx-auto flex max-w-[760px] flex-col gap-[3px]">
            <div className="mx-auto my-3 flex items-center gap-1.5 rounded-xl bg-gold/10 px-3 py-1.5 text-center text-[0.6875rem] text-gold/90">
              {e2e
                ? "🔒 " + t("Messages are end-to-end encrypted. No one outside this chat, not even Aurora, can read them.")
                : "🔒 " + t("Messages are protected by row-level security — only members of this chat can read them.")}
            </div>
            {conv.disappear_after ? (
              <div className="mx-auto mb-2 flex items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 py-1.5 text-center text-[0.6875rem] text-white/60">
                <Timer size={12} /> {t("New messages disappear after {time}.", { time: disappearLabel(conv.disappear_after) })}
              </div>
            ) : null}
            {shown.map((m, i) => {
              const prev = shown[i - 1];
              const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
              const grouped =
                !newDay && !!prev && prev.sender_id === m.sender_id && prev.kind !== "system" && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 12e4;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="sticky top-0 z-10 mx-auto my-2">
                      <span className="glass-soft rounded-full px-3 py-1 text-[0.6875rem] font-medium text-white/65">{dayLabel(m.created_at)}</span>
                    </div>
                  )}
                  {m.kind === "system" ? (
                    <p className="mx-auto my-1 rounded-full bg-white/[0.05] px-3 py-1 text-[0.71875rem] text-white/50">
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
                      flash={flash === m.id}
                      onOpenOnce={() => setViewing(m)}
                      members={members}
                      onVote={(option, on) => {
                        // Show the vote at once; the live update brings everyone else's.
                        setMessages((l) =>
                          l.map((x) => {
                            if (x.id !== m.id) return x;
                            let v = (x.votes ?? []).filter((y) => !(y.user_id === me.id && (y.option === option || !x.media_meta.poll?.multi)));
                            if (on) v = [...v, { user_id: me.id, option }];
                            return { ...x, votes: v };
                          }),
                        );
                        backend.vote(m, option, on).catch((e: Error) => toast(e.message));
                      }}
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
            aria-label={t("Scroll to latest")}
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
                  toast(t("{name} unblocked", { name: face.other!.display_name }));
                })
                .catch((e: Error) => toast(e.message))
            }
            className="glass flex w-full items-center justify-center gap-2 rounded-[28px] px-4 py-4 text-sm text-white/70"
          >
            <Ban size={16} className="text-red-300" />
            {t("You blocked {name}. Tap to unblock.", { name: face.other.display_name })}
          </button>
        </div>
      ) : conv.pending_for === me.id ? (
        <div className="safe-bottom relative z-20 px-2.5 pb-2.5">
          <div className="glass space-y-3 rounded-[28px] px-4 py-4 text-center">
            <p className="text-sm text-white/75">{t("{name} wants to message you. They won't know you've seen it until you accept.", { name: face.name })}</p>
            <div className="flex gap-2">
              <button onClick={() => void answer(false)} className="glass-soft h-11 flex-1 rounded-full text-sm text-white/70">{t("Decline")}</button>
              <button onClick={() => void answer(true)} className="h-11 flex-1 rounded-full bg-crimson text-sm font-semibold">{t("Accept")}</button>
            </div>
          </div>
        </div>
      ) : conv.pending_for && conv.request_sent ? (
        <p className="safe-bottom relative z-20 px-4 pb-5 pt-2 text-center text-sm text-white/50">{t("Request sent. You can write again once {name} accepts.", { name: face.name })}</p>
      ) : announce && !isAdmin(conv, me.id) ? (
        <p className="safe-bottom relative z-20 px-4 pb-5 pt-2 text-center text-sm text-white/50">{t("Only admins can send messages here.")}</p>
      ) : (
      <>
      {conv.pending_for && (
        <p className="relative z-20 px-4 pb-1 text-center text-xs text-white/50">{t("Your first message asks {name} for permission. Send text only.", { name: face.name })}</p>
      )}
      <Composer
        onSchedule={() => setScheduling(true)}
        onSend={(m) => void send(m)}
        onTyping={(on) => room.current?.typing(on)}
        replyTo={replyTo}
        replyName={replyTo ? nameOf(replyTo.sender_id) : ""}
        onCancelReply={() => setReplyTo(null)}
        smartReplies={smart}
        mentionables={conv.is_group ? others.map((o) => o.profile).filter((p): p is NonNullable<typeof p> => !!p?.username) : []}
        onSmartReply={(text) => void send({ kind: "text", body: text })}
      />
      </>
      )}
      <ScheduleSheet conv={conv.id} open={scheduling} onClose={() => setScheduling(false)} />
      <Sheet open={!!result} onClose={() => setResult(null)} title={result?.title}>
        <p className="whitespace-pre-wrap text-[0.9375rem]">{result?.text}</p>
      </Sheet>
      <MessageMenu
        onTranslate={menu?.body && menu.kind === "text" ? () => void ask(menu, "translate") : undefined}
        onTranscribe={menu?.kind === "audio" && !menu.pending ? () => void ask(menu, "transcribe") : undefined}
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
          toast(t("Copied"));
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
        onForward={
          menu?.media_meta.view_once
            ? undefined
            : () => {
                setForwarding(menu);
                setMenu(null);
              }
        }
        starred={!!menu?.starred}
        onStar={
          backend.v3
            ? () => {
                const m = menu;
                setMenu(null);
                if (!m) return;
                const on = !m.starred;
                setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, starred: on } : x)));
                backend.star(m, on).then(() => toast(on ? "Starred" : "Unstarred")).catch((e: Error) => {
                  setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, starred: !on } : x)));
                  toast(e.message);
                });
              }
            : undefined
        }
        pinned={!!menu && pins.includes(menu.id)}
        onPin={
          backend.v3
            ? () => {
                const m = menu;
                setMenu(null);
                if (!m) return;
                const on = !pins.includes(m.id);
                backend.pin(m, on).then(loadPins).catch((e: Error) => toast(e.message));
              }
            : undefined
        }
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
      <ChatInfo conv={conv} messages={messages} open={info} onClose={() => setInfo(false)} onJump={(id) => {
        setInfo(false);
        setTimeout(() => jumpTo(id), 300);
      }} />
      <ViewOnceViewer
        m={viewing}
        onClose={() => {
          const m = viewing;
          setViewing(null);
          if (m) setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, opened: true } : x)));
        }}
      />
    </div>
  );
}
