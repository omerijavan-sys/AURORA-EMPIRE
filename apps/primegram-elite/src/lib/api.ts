import { supabase } from "./supabase";
import { isDeadMedia } from "./media";

export type Profile = { user_id: string; display_name: string | null; username: string | null; avatar_url: string | null; is_verified: boolean; is_official?: boolean; bio?: string | null };
export type Post = {
  id: string; user_id: string; caption: string | null; media_url: string | null; media_type: string | null;
  media_items: unknown; thumbnail_url: string | null; likes_count: number; views_count: number; created_at: string;
  allow_comments: boolean; hide_likes: boolean;
  profile?: Profile | null; liked?: boolean; comments?: number;
};
export type Comment = { id: string; post_id: string; user_id: string; content: string; created_at: string; profile?: Profile | null };

export const PAGE = 10; // small pages: less data per scroll
// Only the columns Elite shows, never select("*"): smaller answers on every request.
const POST_COLS = "id,user_id,caption,media_url,media_type,media_items,thumbnail_url,likes_count,views_count,created_at,allow_comments,hide_likes";
const PROFILE_COLS = "user_id,display_name,username,avatar_url,is_verified,is_official";

const profileCache = new Map<string, Profile>();
export async function profilesFor(ids: string[]) {
  const missing = [...new Set(ids)].filter(id => !profileCache.has(id));
  if (missing.length) {
    const { data } = await supabase.from("profiles").select(PROFILE_COLS).in("user_id", missing);
    (data as Profile[] | null)?.forEach(p => profileCache.set(p.user_id, p));
  }
  return (id: string) => profileCache.get(id) ?? null;
}

let blocked: { at: number; ids: Set<string> } | null = null;
async function blockedIds(me: string | null) {
  if (!me) return new Set<string>();
  if (blocked && Date.now() - blocked.at < 60_000) return blocked.ids;
  const { data, error } = await supabase.rpc("my_blocked_ids");
  const ids = new Set<string>(!error && Array.isArray(data) ? (data as string[]) : []);
  blocked = { at: Date.now(), ids };
  return ids;
}

/** Adds author, my like and the comment count to posts, in three requests for the whole page (not three per post). */
async function decorate(rows: Post[], me: string | null): Promise<Post[]> {
  if (!rows.length) return rows;
  const ids = rows.map(p => p.id);
  const [who, likes, comments] = await Promise.all([
    profilesFor(rows.map(p => p.user_id)),
    me ? supabase.from("post_likes").select("post_id").eq("user_id", me).in("post_id", ids) : Promise.resolve({ data: [] }),
    supabase.from("post_comments").select("post_id").in("post_id", ids).limit(1000),
  ]);
  const liked = new Set(((likes.data ?? []) as { post_id: string }[]).map(l => l.post_id));
  const counts = new Map<string, number>();
  ((comments.data ?? []) as { post_id: string }[]).forEach(c => counts.set(c.post_id, (counts.get(c.post_id) ?? 0) + 1));
  return rows.map(p => ({ ...p, profile: who(p.user_id), liked: liked.has(p.id), comments: counts.get(p.id) ?? 0 }));
}

const visible = (rows: Post[], hide: Set<string>) =>
  rows.filter(p => !hide.has(p.user_id) && !isDeadMedia(p.media_url) && !isDeadMedia(p.media_items ? JSON.stringify(p.media_items) : null));

/** Newest posts, like Primegram X's home feed (no stories, no 18+). */
export async function loadFeed(page: number, me: string | null) {
  const [{ data, error }, hide] = await Promise.all([
    supabase.from("posts").select(POST_COLS).neq("media_type", "story").eq("is_adult", false)
      .order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1),
    blockedIds(me),
  ]);
  if (error) throw error;
  const rows = (data ?? []) as Post[];
  return { posts: await decorate(visible(rows, hide), me), more: rows.length === PAGE };
}

export async function loadPost(id: string, me: string | null) {
  const { data, error } = await supabase.from("posts").select(POST_COLS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? (await decorate([data as Post], me))[0] : null;
}

export async function loadUserPosts(userId: string, page: number) {
  const { data, error } = await supabase.from("posts").select(POST_COLS).eq("user_id", userId).neq("media_type", "story").eq("is_adult", false)
    .order("created_at", { ascending: false }).range(page * 12, page * 12 + 11);
  if (error) throw error;
  const rows = (data ?? []) as Post[];
  return { posts: visible(rows, new Set()), more: rows.length === 12 };
}

export async function setLike(postId: string, me: string, on: boolean) {
  const { error } = on
    ? await supabase.from("post_likes").insert({ post_id: postId, user_id: me })
    : await supabase.from("post_likes").delete().eq("post_id", postId).eq("user_id", me);
  if (error && !/duplicate/i.test(error.message)) throw error;
}

export async function loadComments(postId: string) {
  const { data, error } = await supabase.from("post_comments").select("id,post_id,user_id,content,created_at").eq("post_id", postId)
    .order("created_at", { ascending: true }).limit(100);
  if (error) throw error;
  const rows = (data ?? []) as Comment[];
  const who = await profilesFor(rows.map(c => c.user_id));
  return rows.map(c => ({ ...c, profile: who(c.user_id) }));
}

export async function addComment(postId: string, me: string, content: string) {
  const { data, error } = await supabase.from("post_comments").insert({ post_id: postId, user_id: me, content }).select("id,post_id,user_id,content,created_at").single();
  if (error) throw error;
  const who = await profilesFor([me]);
  return { ...(data as Comment), profile: who(me) };
}

export async function deletePost(postId: string, me: string) {
  const { error } = await supabase.from("posts").delete().eq("id", postId).eq("user_id", me);
  if (error) throw error;
}

export async function loadProfile(userId: string, me: string | null) {
  const [{ data, error }, followers, following, posts, mine] = await Promise.all([
    supabase.from("profiles").select(`${PROFILE_COLS},bio`).eq("user_id", userId).maybeSingle(),
    supabase.from("follows").select("id", { count: "exact", head: true }).eq("following_id", userId),
    supabase.from("follows").select("id", { count: "exact", head: true }).eq("follower_id", userId),
    supabase.from("posts").select("id", { count: "exact", head: true }).eq("user_id", userId).neq("media_type", "story"),
    me && me !== userId ? supabase.from("follows").select("id").eq("follower_id", me).eq("following_id", userId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (error) throw error;
  return {
    profile: data as Profile | null,
    followers: followers.count ?? 0, following: following.count ?? 0, posts: posts.count ?? 0,
    iFollow: !!mine.data,
  };
}

export async function setFollow(me: string, userId: string, on: boolean) {
  const { error } = on
    ? await supabase.from("follows").insert({ follower_id: me, following_id: userId })
    : await supabase.from("follows").delete().eq("follower_id", me).eq("following_id", userId);
  if (error && !/duplicate/i.test(error.message)) throw error;
}

export async function createPost(me: string, caption: string, mediaUrl: string | null, mediaType: "image" | "video" | "text") {
  const { error } = await supabase.from("posts").insert({ user_id: me, caption: caption || null, media_url: mediaUrl, media_type: mediaType, is_adult: false });
  if (error) throw error;
}

/** Link to the post on Primegram X, so anyone can open it. */
export const postLink = (id: string) => `https://primegramx.co.ke/?post=${id}`;

/* ---------- Search ---------- */

// Characters that would break the filter syntax are dropped.
const term = (q: string) => q.replace(/[%*,()\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);

export async function search(q: string, me: string | null) {
  const t = term(q);
  if (t.length < 2) return { people: [] as Profile[], posts: [] as Post[] };
  const [people, posts] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLS).or(`username.ilike.%${t}%,display_name.ilike.%${t}%`).limit(20),
    supabase.from("posts").select(POST_COLS).neq("media_type", "story").eq("is_adult", false).ilike("caption", `%${t}%`)
      .order("created_at", { ascending: false }).limit(18),
  ]);
  if (people.error) throw people.error;
  const hide = await blockedIds(me);
  ((people.data ?? []) as Profile[]).forEach(p => profileCache.set(p.user_id, p));
  return {
    people: ((people.data ?? []) as Profile[]).filter(p => !hide.has(p.user_id)),
    posts: visible((posts.data ?? []) as Post[], hide),
  };
}

/** Newest people on Primegram, shown before anything is typed. */
export async function newPeople(me: string | null) {
  let q = supabase.from("profiles").select(PROFILE_COLS).order("created_at", { ascending: false }).limit(15);
  if (me) q = q.neq("user_id", me);
  const { data } = await q;
  ((data ?? []) as Profile[]).forEach(p => profileCache.set(p.user_id, p));
  return (data ?? []) as Profile[];
}

/* ---------- Alerts: built from what Primegram X already stores ---------- */

export type Alert = { kind: "follow" | "comment" | "like"; user_id: string; post_id?: string; text?: string; at: string; profile?: Profile | null };

export async function loadAlerts(me: string) {
  const [{ data: mine }, follows] = await Promise.all([
    supabase.from("posts").select("id").eq("user_id", me).order("created_at", { ascending: false }).limit(30),
    supabase.from("follows").select("follower_id,created_at").eq("following_id", me).order("created_at", { ascending: false }).limit(30),
  ]);
  const ids = ((mine ?? []) as { id: string }[]).map(p => p.id);
  const [comments, likes] = ids.length ? await Promise.all([
    supabase.from("post_comments").select("post_id,user_id,content,created_at").in("post_id", ids).neq("user_id", me).order("created_at", { ascending: false }).limit(40),
    supabase.from("post_likes").select("post_id,user_id,created_at").in("post_id", ids).neq("user_id", me).order("created_at", { ascending: false }).limit(40),
  ]) : [{ data: [] }, { data: [] }];
  const list: Alert[] = [
    ...((follows.data ?? []) as any[]).map(f => ({ kind: "follow" as const, user_id: f.follower_id, at: f.created_at })),
    ...((comments.data ?? []) as any[]).map(c => ({ kind: "comment" as const, user_id: c.user_id, post_id: c.post_id, text: c.content, at: c.created_at })),
    ...((likes.data ?? []) as any[]).map(l => ({ kind: "like" as const, user_id: l.user_id, post_id: l.post_id, at: l.created_at })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
  const hide = await blockedIds(me);
  const who = await profilesFor(list.map(a => a.user_id));
  return list.filter(a => !hide.has(a.user_id)).map(a => ({ ...a, profile: who(a.user_id) }));
}

export { blockedIds };
