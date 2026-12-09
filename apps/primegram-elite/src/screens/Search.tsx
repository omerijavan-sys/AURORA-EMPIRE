import { useEffect, useState } from "preact/hooks";
import { search, newPeople, type Post, type Profile } from "../lib/api";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, errorText } from "../lib/ui";
import { Avatar, Name, Spinner, Icon, ICONS, Photo } from "./bits";

const kept = { q: "", people: [] as Profile[], posts: [] as Post[], fresh: [] as Profile[] };

export function PersonRow({ p }: { p: Profile }) {
  return (
    <button class="person" onClick={() => go(`u/${p.user_id}`)}>
      <Avatar p={p} size={44} />
      <span><Name p={p} />{p.username && <small class="muted">@{p.username}</small>}</span>
    </button>
  );
}

export default function Search() {
  const [q, setQ] = useState(kept.q);
  const [res, setRes] = useState({ people: kept.people, posts: kept.posts });
  const [fresh, setFresh] = useState(kept.fresh);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!kept.fresh.length) newPeople(myId()).then(p => { kept.fresh = p; setFresh(p); }).catch(() => {}); }, []);

  // Searches only when typing stops (no request per letter).
  useEffect(() => {
    kept.q = q;
    if (q.trim().length < 2) { setRes({ people: [], posts: [] }); return; }
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await search(q, myId()); kept.people = r.people; kept.posts = r.posts; setRes(r); }
      catch (e) { toast(errorText(e)); }
      finally { setBusy(false); }
    }, 500);
    return () => clearTimeout(t);
  }, [q]);

  const typed = q.trim().length >= 2;
  return (
    <section class="screen">
      <input type="search" placeholder="Search people and posts" value={q} onInput={e => setQ(e.currentTarget.value)} autoFocus={!q} />
      {busy && <Spinner />}
      {!typed && <>
        <h2 class="sub">New on Primegram</h2>
        {fresh.map(p => <PersonRow key={p.user_id} p={p} />)}
      </>}
      {typed && !busy && <>
        {!!res.people.length && <h2 class="sub">People</h2>}
        {res.people.map(p => <PersonRow key={p.user_id} p={p} />)}
        {!!res.posts.length && <h2 class="sub">Posts</h2>}
        <div class="grid">
          {res.posts.map(p => {
            const src = p.media_type === "video" ? p.thumbnail_url : p.media_url;
            return <button key={p.id} class="tile" onClick={() => go(`p/${p.id}`)}>
              {src ? <Photo src={src} cls="" ask={false} fallback={<span>{(p.caption ?? "").slice(0, 60) || "Photo"}</span>} /> : <span>{(p.caption ?? "").slice(0, 60)}</span>}
              {p.media_type === "video" && <span class="tile-play"><Icon d={ICONS.play} filled /></span>}
            </button>;
          })}
        </div>
        {!res.people.length && !res.posts.length && <p class="muted center">Nothing found for “{q.trim()}”.</p>}
      </>}
    </section>
  );
}
