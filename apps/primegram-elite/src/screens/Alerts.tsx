import { useEffect, useState } from "preact/hooks";
import { loadAlerts, type Alert } from "../lib/api";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, timeAgo, errorText } from "../lib/ui";
import { Avatar, nameOf, Spinner } from "./bits";

const SEEN = "elite_alerts_seen";
const kept = { list: null as Alert[] | null, at: 0, me: "" };

export default function Alerts() {
  const me = myId();
  const [list, setList] = useState<Alert[] | null>(kept.me === me ? kept.list : null);
  const [seen] = useState(() => { try { return localStorage.getItem(SEEN) || ""; } catch { return ""; } });

  useEffect(() => {
    if (!me) return;
    if (kept.me === me && kept.list && Date.now() - kept.at < 2 * 60_000) return;
    loadAlerts(me).then(l => { Object.assign(kept, { list: l, at: Date.now(), me }); setList(l); }).catch(e => { toast(errorText(e)); setList([]); });
  }, [me]);
  useEffect(() => { try { localStorage.setItem(SEEN, new Date().toISOString()); } catch { /* ignore */ } }, []);

  if (!me) return <section class="screen"><p class="muted">Sign in to see who follows you and reacts to your posts.</p><button class="btn" onClick={() => go("signin")}>Sign in</button></section>;

  const say = (a: Alert) => a.kind === "follow" ? "started following you" : a.kind === "like" ? "liked your post" : `commented: ${a.text ?? ""}`;
  return (
    <section class="screen">
      <h1 class="title">Alerts</h1>
      {list === null ? <Spinner /> : !list.length ? <p class="muted">Nothing yet. When people follow you, like or comment on your posts, you'll see it here.</p> :
        list.map((a, i) => (
          <button key={i} class={`alert${a.at > seen ? " new" : ""}`} onClick={() => go(a.post_id ? `p/${a.post_id}` : `u/${a.user_id}`)}>
            <Avatar p={a.profile} size={40} />
            <span><b>{nameOf(a.profile)}</b> {say(a)} <small class="muted">{timeAgo(a.at)}</small></span>
          </button>
        ))}
    </section>
  );
}
