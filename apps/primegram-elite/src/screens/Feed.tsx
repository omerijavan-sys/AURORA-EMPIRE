import { useEffect, useRef, useState } from "preact/hooks";
import { loadFeed, PAGE, type Post } from "../lib/api";
import { myId } from "../lib/session";
import { toast, errorText } from "../lib/ui";
import PostCard from "./PostCard";
import { Spinner } from "./bits";
import { keep, kept as saved } from "../lib/store";

// Kept between tab switches, so coming back to Home costs no data.
const kept = { posts: [] as Post[], page: 0, more: true, at: 0, me: null as string | null };
// On a cold start, show the copy saved on the phone straight away (works offline too).
function restore() {
  if (kept.posts.length) return;
  const copy = saved<{ me: string | null; posts: Post[] }>("feed");
  if (copy && copy.value.me === myId()) Object.assign(kept, { posts: copy.value.posts, at: copy.at, me: copy.value.me, page: Math.ceil(copy.value.posts.length / PAGE) });
}
/** After posting, the next visit to Home loads fresh. */
export const feedStale = () => { kept.at = 0; };

export default function Feed() {
  restore();
  const [posts, setPosts] = useState(kept.posts);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(kept.more);
  const end = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  const load = async (reset: boolean) => {
    if (busyRef.current || (!reset && !kept.more) || !navigator.onLine) return;
    busyRef.current = true; setBusy(true);
    try {
      const page = reset ? 0 : kept.page;
      const r = await loadFeed(page, myId());
      kept.posts = reset ? r.posts : [...kept.posts, ...r.posts.filter(p => !kept.posts.some(k => k.id === p.id))];
      kept.page = page + 1; kept.more = r.more; kept.at = Date.now(); kept.me = myId();
      setPosts(kept.posts); setMore(r.more);
      if (reset) keep("feed", { me: kept.me, posts: kept.posts.slice(0, 20) });
    } catch (e) { toast(errorText(e)); }
    finally { busyRef.current = false; setBusy(false); }
  };

  useEffect(() => {
    // Refresh only if empty, another account, or older than 5 minutes.
    if (kept.me !== myId()) { kept.posts = []; setPosts([]); }
    if ((!kept.posts.length || kept.me !== myId() || Date.now() - kept.at > 5 * 60_000) && navigator.onLine) void load(true);
  }, []);

  // Next page loads only when the end of the list is close.
  useEffect(() => {
    if (!end.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) void load(false); }, { rootMargin: "600px" });
    io.observe(end.current);
    return () => io.disconnect();
  }, [posts.length]);

  const gone = (id: string) => { kept.posts = kept.posts.filter(p => p.id !== id); setPosts(kept.posts); };

  return (
    <section>
      <div class="bar"><button class="btn small ghost" onClick={() => load(true)} disabled={busy}>Refresh</button></div>
      {posts.map(p => <PostCard key={p.id} post={p} onGone={() => gone(p.id)} />)}
      <div ref={end} class="end">{busy ? <Spinner /> : !more ? <span class="muted">You're all caught up</span> : null}</div>
      {!busy && !posts.length && <p class="muted center">No posts to show yet.</p>}
    </section>
  );
}
