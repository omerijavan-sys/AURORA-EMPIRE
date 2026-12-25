// The signed-in app: loads chats, status and calls, keeps them live, and lays out the list and the open chat.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { backend } from "./lib/backend";
import { cache, flushOutbox } from "./lib/offline";
import { chatFace, Ctx, myRow, type AppState } from "./lib/ctx";
import type { Call, Conversation, Profile, StatusGroup } from "./lib/types";
import { Backdrop, Dock, SOFT, Spinner, Toast, type Tab } from "./components/ui";
import { CallProvider } from "./components/Calls";
import { ChatsTab } from "./screens/ChatsTab";
import { StatusTab } from "./screens/StatusTab";
import { CallsTab } from "./screens/CallsTab";
import { AuroraTab } from "./screens/AuroraTab";
import { SettingsTab } from "./screens/SettingsTab";
import { ChatScreen } from "./screens/ChatScreen";
import { SignIn } from "./screens/SignIn";
import { JoinSheet, takeJoinCode } from "./components/JoinSheet";
import { messageAlert } from "./lib/tones";
import { usePrefs } from "./lib/prefs";
import { t } from "./lib/i18n";
import { refreshNativePush } from "./lib/push";
import { LockGate } from "./components/LockScreen";
import { TwoStepGate } from "./components/TwoStep";

const CALLS_SEEN = "aurora-calls-seen";

// Read an invite link before sign-in can change the address.
const initialJoin = takeJoinCode();

// A scanned QR code (?u=name) and the return from paying for the badge (?badge=1), kept across sign-in.
{
  const url = new URL(location.href);
  const u = url.searchParams.get("u");
  if (u) sessionStorage.setItem("nuron-add", u);
  if (url.searchParams.get("badge")) sessionStorage.setItem("nuron-badge", "1");
  if (u || url.searchParams.has("badge")) {
    for (const k of ["u", "badge", "trxref", "reference"]) url.searchParams.delete(k);
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
}

export function Root() {
  const [me, setMe] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const { lang } = usePrefs();
  useEffect(() => {
    void backend.getSession().then((p) => {
      setMe(p);
      setLoading(false);
    });
  }, []);
  if (loading)
    return (
      <>
        <Backdrop accent="#e0354b" />
        <div className="grid min-h-dvh place-items-center">
          <Spinner size={28} />
        </div>
      </>
    );
  if (!me)
    return (
      <>
        <Backdrop accent="#e0354b" />
        <SignIn onDone={setMe} />
      </>
    );
  // Changing the language redraws the whole app in the new language.
  const signOut = async () => {
    await backend.signOut();
    setMe(null);
  };
  return (
    <TwoStepGate key={me.id} onCancel={() => void signOut()}>
      <LockGate onForgot={() => void signOut()}>
        <App key={lang} me={me} setMe={setMe} signOut={signOut} />
      </LockGate>
    </TwoStepGate>
  );
}

function App({ me, setMe, signOut }: { me: Profile; setMe(p: Profile): void; signOut(): Promise<void> }) {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem("nuron-badge") ? "settings" : "chats"));
  const [joinCode, setJoinCode] = useState<string | null>(initialJoin ?? sessionStorage.getItem("aurora-join-code"));
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [statuses, setStatuses] = useState<StatusGroup[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [online, setOnline] = useState<Set<string>>(new Set());
  // A tapped notification opens /chat/?c=<chat id>.
  const [activeChat, setActiveChat] = useState<string | null>(() => {
    const url = new URL(location.href);
    const c = url.searchParams.get("c");
    if (c) {
      url.searchParams.delete("c");
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    return c;
  });
  useEffect(() => {
    const onMsg = (e: MessageEvent<{ type?: string; id?: string | null }>) => {
      if (e.data?.type === "open-chat" && e.data.id) {
        setTab("chats");
        setActiveChat(e.data.id);
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, []);
  const [toastText, setToastText] = useState<string | null>(null);
  const [accentOverride, setAccent] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [callsSeen, setCallsSeen] = useState(() => localStorage.getItem(CALLS_SEEN) ?? new Date(0).toISOString());

  const refresh = useCallback(() => {
    backend
      .listConversations()
      .then((list) => {
        setConvs(list);
        cache.saveChats(list);
      })
      .catch((e) => {
        console.error(e);
        // No connection: show the chats from the last time.
        setConvs((now) => (now.length ? now : (cache.chats() ?? [])));
      });
  }, []);

  // Messages written offline go out when the connection is back.
  useEffect(() => {
    const flush = () => void flushOutbox((conv, input) => backend.sendMessage(conv, input)).then(refresh);
    const back = () => (backend.startedOffline ? location.reload() : flush());
    flush();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [refresh]);
  const refreshStatuses = useCallback(() => {
    backend.listStatuses().then(setStatuses).catch(console.error);
  }, []);
  const refreshCalls = useCallback(() => {
    backend.listCalls().then(setCalls).catch(console.error);
  }, []);

  const refreshBlocked = useCallback(() => {
    backend.blockedIds().then(setBlocked).catch(console.error);
  }, []);

  // A tone for new messages while the app is in front, unless that chat is open or muted.
  // In the background the push notification makes the phone's own sound.
  const live = useRef({ convs, activeChat });
  live.current = { convs, activeChat };
  const onIncoming = useCallback((m: { conversation_id: string }) => {
    if (document.visibilityState !== "visible") return;
    const { convs: list, activeChat: openId } = live.current;
    if (openId === m.conversation_id) return;
    const c = list.find((x) => x.id === m.conversation_id);
    if (c && myRow(c, me.id)?.muted) return;
    messageAlert(!!c?.is_group);
  }, [me.id]);

  useEffect(() => {
    refresh();
    refreshBlocked();
    refreshStatuses();
    refreshCalls();
    const stops = [
      backend.onInboxChange(() => {
        refresh();
        refreshCalls();
      }, onIncoming),
      backend.onStatusChange(refreshStatuses),
      backend.onPresence(setOnline),
    ];
    return () => stops.forEach((s) => s());
  }, [refresh, refreshBlocked, refreshStatuses, refreshCalls, onIncoming]);

  const toast = useCallback((t: string) => {
    setToastText(t);
    setTimeout(() => setToastText((x) => (x === t ? null : x)), 2600);
  }, []);

  useEffect(() => {
    const name = sessionStorage.getItem("nuron-add")?.toLowerCase();
    if (!name) return;
    sessionStorage.removeItem("nuron-add");
    void (async () => {
      try {
        const who = (await backend.findPeople(name)).find((p) => p.username?.toLowerCase() === name);
        if (!who) return toast(t("No one found on Primegram."));
        const id = await backend.startDirect(who.id);
        refresh();
        setActiveChat(id);
      } catch (e) {
        toast((e as Error).message);
      }
    })();
  }, [refresh, toast]);

  useEffect(() => {
    void refreshNativePush().catch(() => undefined);
  }, []);

  const open = convs.find((c) => c.id === activeChat) ?? null;
  const accent = accentOverride ?? (open ? chatFace(open, me.id).color : me.accent_color);
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accent);
  }, [accent]);

  // Like WhatsApp, muted chats don't add to the badge on the Chats tab.
  const unread = convs.reduce((n, c) => n + Number((c.unread ?? 0) > 0 && !myRow(c, me.id)?.muted && !myRow(c, me.id)?.archived && c.pending_for !== me.id), 0);
  const missed = calls.filter((c) => c.status === "missed" && c.callee_id === me.id && c.started_at > callsSeen).length;

  const pickTab = (t: Tab) => {
    setTab(t);
    setActiveChat(null);
    if (t === "calls") {
      const now = new Date().toISOString();
      setCallsSeen(now);
      localStorage.setItem(CALLS_SEEN, now);
    }
  };

  const base: AppState = useMemo(
    () => ({
      me, setMe, convs, refresh, online, activeChat, openChat: setActiveChat, toast,
      statuses, refreshStatuses, calls, refreshCalls, setAccent, signOut, blocked, refreshBlocked,
    }),
    [me, setMe, convs, refresh, online, activeChat, toast, statuses, refreshStatuses, calls, refreshCalls, signOut, blocked, refreshBlocked],
  );

  return (
    <CallProvider base={base}>
      {(ctx) => (
        <Ctx.Provider value={ctx}>
          <Backdrop accent={accent} />
          <Toast text={toastText} />
          <JoinSheet code={joinCode} onClose={() => setJoinCode(null)} />
          <div className="mx-auto flex h-dvh w-full max-w-[1200px] overflow-hidden">
            <section className={`relative h-full w-full flex-col md:flex md:w-[400px] md:shrink-0 md:border-r md:border-white/[0.06] ${open ? "hidden" : "flex"}`}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={tab} className="h-full" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={SOFT}>
                  {tab === "chats" && <ChatsTab onAurora={() => pickTab("aurora")} />}
                  {tab === "status" && <StatusTab />}
                  {tab === "calls" && <CallsTab />}
                  {tab === "aurora" && <AuroraTab />}
                  {tab === "settings" && <SettingsTab />}
                </motion.div>
              </AnimatePresence>
              <div className="md:contents">
                <Dock tab={tab} onTab={pickTab} unread={unread} missed={missed} />
              </div>
            </section>
            <section className={`relative h-full min-w-0 flex-1 ${open ? "block" : "hidden md:block"}`}>
              <AnimatePresence mode="wait">
                {open ? (
                  <motion.div
                    key={open.id}
                    className="h-full"
                    initial={{ opacity: 0, x: 60, scale: 0.98 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 60 }}
                    transition={SOFT}
                  >
                    <ChatScreen conv={open} onBack={() => setActiveChat(null)} />
                  </motion.div>
                ) : (
                  <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="hidden h-full place-items-center md:grid">
                    <div className="glass rounded-[32px] px-10 py-8 text-center">
                      <p className="text-lg font-semibold">{t("Nuron")}</p>
                      <p className="mt-1 text-sm text-white/50">{t("Pick a chat to start messaging. One-to-one text is end-to-end encrypted.")}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </div>
        </Ctx.Provider>
      )}
    </CallProvider>
  );
}
