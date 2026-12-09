import { useEffect, useState } from "preact/hooks";
import { useRoute, go } from "./lib/router";
import { supabase } from "./lib/supabase";
import Placeholder from "./screens/Placeholder";

const TABS = [
  { id: "feed", label: "Home", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { id: "search", label: "Search", icon: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM21 21l-4.3-4.3" },
  { id: "create", label: "Post", icon: "M12 5v14M5 12h14" },
  { id: "alerts", label: "Alerts", icon: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" },
  { id: "me", label: "Profile", icon: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];

export default function App() {
  const current = useRoute();
  const tab = current.split("/")[0];
  const [who, setWho] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setWho(data.session?.user.email ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setWho(session?.user.email ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <div class="shell">
      <header class="top">
        <span class="logo">Primegram <b>Elite</b></span>
      </header>
      <main>
        <Placeholder title={TABS.find(t => t.id === tab)?.label ?? "Primegram Elite"} note={who === undefined ? "Loading…" : who ? `Signed in as ${who}. Screens come in the next step.` : "Not signed in yet. Sign-in and screens come in the next step."} />
      </main>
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
