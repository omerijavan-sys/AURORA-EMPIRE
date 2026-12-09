import { useState } from "preact/hooks";
import { type Post, setLike, deletePost, postLink } from "../lib/api";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, timeAgo, count, errorText } from "../lib/ui";
import { Avatar, Name, Icon, ICONS, Photo } from "./bits";
import { useSaver } from "../lib/saver";

type Item = { url: string; type?: string; thumb?: string | null };
const itemsOf = (p: Post): Item[] => {
  const extra = Array.isArray(p.media_items) ? (p.media_items as Item[]).filter(i => i && typeof i.url === "string") : [];
  if (extra.length) return extra;
  return p.media_url ? [{ url: p.media_url, type: p.media_type ?? "image", thumb: p.thumbnail_url }] : [];
};

/** Videos never autoplay or preload: only the small cover is downloaded until the person taps play. */
function Video({ item }: { item: Item }) {
  const [on, setOn] = useState(false);
  const saver = useSaver();
  if (on) return <video class="media" src={item.url} poster={item.thumb ?? undefined} controls autoPlay playsInline preload="metadata" />;
  return (
    <button class="media video-cover" onClick={() => setOn(true)} aria-label="Play video">
      {item.thumb && !saver ? <img src={item.thumb} loading="lazy" decoding="async" alt="" /> : <span class="muted">Video · tap to play</span>}
      <span class="play"><Icon d={ICONS.play} filled /></span>
    </button>
  );
}

function Media({ post }: { post: Post }) {
  const items = itemsOf(post);
  if (!items.length) return null;
  const one = (i: Item, k: number) => (i.type === "video"
    ? <Video key={k} item={i} />
    : <Photo key={k} src={i.url} />);
  if (items.length === 1) return one(items[0], 0);
  return <div class="strip">{items.map(one)}<span class="pill">{items.length} photos</span></div>;
}

export default function PostCard({ post, full, onGone }: { post: Post; full?: boolean; onGone?: () => void }) {
  const [liked, setLiked] = useState(!!post.liked);
  const [likes, setLikes] = useState(post.likes_count);
  const [open, setOpen] = useState(full);
  const me = myId();
  const cap = post.caption ?? "";
  const long = cap.length > 180 && !open;

  const like = async () => {
    if (!me) return toast("Sign in to like posts");
    const next = !liked;
    setLiked(next); setLikes(n => Math.max(0, n + (next ? 1 : -1)));
    try { await setLike(post.id, me, next); post.liked = next; post.likes_count += next ? 1 : -1; }
    catch (e) { setLiked(!next); setLikes(n => Math.max(0, n + (next ? -1 : 1))); toast(errorText(e)); }
  };
  const share = async () => {
    const url = postLink(post.id);
    const native = (window as any).EliteNative; // inside the Android app
    if (native?.shareText) return native.shareText(url);
    try { if (navigator.share) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); toast("Link copied"); } } catch { /* cancelled */ }
  };
  const remove = async () => {
    if (!me || !confirm("Delete this post? This can't be undone.")) return;
    try { await deletePost(post.id, me); toast("Post deleted"); onGone?.(); } catch (e) { toast(errorText(e)); }
  };

  return (
    <article class="post">
      <header class="row">
        <button class="who" onClick={() => go(`u/${post.user_id}`)}>
          <Avatar p={post.profile} />
          <span><Name p={post.profile} /><small class="muted">{timeAgo(post.created_at)}</small></span>
        </button>
        {me === post.user_id && <button class="link danger" onClick={remove}>Delete</button>}
      </header>
      <Media post={post} />
      {cap && <p class="caption" onClick={() => !full && go(`p/${post.id}`)}>{long ? cap.slice(0, 180) + "… " : cap}{long && <button class="link" onClick={e => { e.stopPropagation(); setOpen(true); }}>more</button>}</p>}
      <footer class="actions">
        <button class={liked ? "on-like" : ""} onClick={like} aria-pressed={liked} aria-label="Like"><Icon d={ICONS.heart} filled={liked} />{!post.hide_likes && <span>{count(likes)}</span>}</button>
        {post.allow_comments !== false && <button onClick={() => go(`p/${post.id}`)} aria-label="Comments"><Icon d={ICONS.chat} /><span>{count(post.comments ?? 0)}</span></button>}
        <button onClick={share} aria-label="Share"><Icon d={ICONS.share} /></button>
      </footer>
    </article>
  );
}
