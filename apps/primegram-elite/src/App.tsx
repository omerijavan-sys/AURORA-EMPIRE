import { useEffect, useState } from "preact/hooks";
import { useRoute, go } from "./lib/router";
import { unreadCount } from "./lib/chat";
import { serverReachable } from "./lib/usage";
import { supabase } from "./lib/supabase";
import { useSession, isGuest } from "./lib/session";
import Auth from "./screens/Auth";
import Feed from "./screens/Feed";
import PostView from "./screens/PostView";
import Profile from "./screens/Profile";
import Create from "./screens/Create";
import Search from "./screens/Search";
import Alerts from "./screens/Alerts";
import Chats from "./screens/Chats";
import ChatView from "./screens/ChatView";
import { Spinner } from "./screens/bits";

const TABS = [
  { id: "feed", label: "Home", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { id: "search", label: "Search", icon: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM21 21l-4.3-4.3" },
  { id: "create", label: "Post", icon: "M12 5v14M5 12h14" },
  { id: "chats", label: "Messages", icon: "M4 5h16v11H9l-5 4z" },
  { id: "me", label: "Profile", icon: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];

function Screen({ path, me }: { path: string; me: string | null }) {
  const [tab, arg] = path.split("/");
  switch (tab) {
    case "feed": return <Feed />;
    case "p": return <PostView key={arg} id={arg} />;
    case "u": return <Profile key={arg} userId={arg} />;
    case "me": return me ? <Profile key={me} userId={me} /> : <Auth />;
    case "create": return <Create />;
    case "search": return <Search />;
    case "alerts": return <Alerts />;
    case "chats": return <Chats />;
    case "chat": return <ChatView key={arg} other={arg} />;
    default: go("feed"); return null;
  }
}

function useOnline() {
  const [on, setOn] = useState(navigator.onLine && serverReachable());
  useEffect(() => {
    const f = () => setOn(navigator.onLine && serverReachable());
    const events = ["online", "offline", "elite:net"];
    events.forEach(e => addEventListener(e, f));
    return () => events.forEach(e => removeEventListener(e, f));
  }, []);
  // While offline, a tiny check every 15 s notices when Primegram can be reached again (it costs nothing while offline).
  useEffect(() => {
    if (on) return;
    const t = setInterval(() => { if (!document.hidden) void supabase.from("profiles").select("user_id", { head: true }).limit(1); }, 15_000);
    return () => clearInterval(t);
  }, [on]);
  return on;
}

/** Unread messages badge: one tiny count request a minute, only while the app is on screen. */
function useUnread(me: string | null, path: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!me) { setN(0); return; }
    const check = () => { if (!document.hidden) unreadCount(me).then(setN).catch(() => {}); };
    check();
    const t = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [me, path.split("/")[0]]); // and again on each tab change (after reading a chat, for example)
  return n;
}

export default function App() {
  const path = useRoute();
  const session = useSession();
  const unread = useUnread(session?.user.id ?? null, path);
  const online = useOnline();
  if (session === undefined) return <div class="splash"><Spinner /></div>;
  const me = session?.user.id ?? null;
  if (path === "signin" || (!me && !isGuest())) return <Auth />;
  const tab = path.split("/")[0];

  return (
    <div class="shell">
      <header class="top">
        <span class="logo">Primegram <b>Elite</b></span>
        {me
          ? <button class={`bell${tab === "alerts" ? " on" : ""}`} onClick={() => go("alerts")} aria-label="Alerts"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" /></svg></button>
          : <button class="btn small" onClick={() => go("signin")}>Sign in</button>}
      </header>
      {!online && <div class="offline">You're offline. Showing what's saved on your phone.</div>}
      <main><Screen path={path} me={me} /></main>
      <nav class="tabs">
        {TABS.map(t => (
          <button key={t.id} class={tab === t.id || (t.id === "chats" && tab === "chat") ? "on" : ""} onClick={() => go(t.id)} aria-label={t.label}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
            <span>{t.label}</span>
            {t.id === "chats" && unread > 0 && <i class="badge">{unread > 99 ? "99+" : unread}</i>}
          </button>
        ))}
      </nav>
    </div>
  );
}
