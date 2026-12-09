import { useRoute, go } from "./lib/router";
import { useSession, isGuest } from "./lib/session";
import Auth from "./screens/Auth";
import Feed from "./screens/Feed";
import PostView from "./screens/PostView";
import Profile from "./screens/Profile";
import Create from "./screens/Create";
import { Spinner } from "./screens/bits";

const TABS = [
  { id: "feed", label: "Home", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { id: "search", label: "Search", icon: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM21 21l-4.3-4.3" },
  { id: "create", label: "Post", icon: "M12 5v14M5 12h14" },
  { id: "alerts", label: "Alerts", icon: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" },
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
    case "search": case "alerts":
      return <section class="screen"><h1 class="title">{tab === "search" ? "Search" : "Alerts"}</h1><div class="card muted">Coming in the next step.</div></section>;
    default: go("feed"); return null;
  }
}

export default function App() {
  const path = useRoute();
  const session = useSession();
  if (session === undefined) return <div class="splash"><Spinner /></div>;
  const me = session?.user.id ?? null;
  if (path === "signin" || (!me && !isGuest())) return <Auth />;
  const tab = path.split("/")[0];

  return (
    <div class="shell">
      <header class="top">
        <span class="logo">Primegram <b>Elite</b></span>
        {!me && <button class="btn small" onClick={() => go("signin")}>Sign in</button>}
      </header>
      <main><Screen path={path} me={me} /></main>
      <nav class="tabs">
        {TABS.map(t => (
          <button key={t.id} class={tab === t.id ? "on" : ""} onClick={() => go(t.id)} aria-label={t.label}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
