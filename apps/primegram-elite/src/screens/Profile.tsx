import { useEffect, useState } from "preact/hooks";
import { loadProfile, loadUserPosts, setFollow, type Post, type Profile as P } from "../lib/api";
import { myId } from "../lib/session";
import { supabase } from "../lib/supabase";
import { forgetAll } from "../lib/store";
import { go } from "../lib/router";
import { toast, count, errorText } from "../lib/ui";
import DataSaver from "./DataSaver";
import { Avatar, Name, Back, Spinner, Icon, ICONS, Photo } from "./bits";

type Info = { profile: P | null; followers: number; following: number; posts: number; iFollow: boolean };

function Tile({ p }: { p: Post }) {
  const video = p.media_type === "video";
  const src = video ? p.thumbnail_url : p.media_url;
  return (
    <button class="tile" onClick={() => go(`p/${p.id}`)} aria-label="Open post">
      {src ? <Photo src={src} cls="" ask={false} fallback={<span>{(p.caption ?? "").slice(0, 60) || (video ? "Video" : "Photo")}</span>} /> : <span>{(p.caption ?? "").slice(0, 60)}</span>}
      {video && <span class="tile-play"><Icon d={ICONS.play} filled /></span>}
    </button>
  );
}

export default function Profile({ userId }: { userId: string }) {
  const me = myId();
  const mine = userId === me;
  const [info, setInfo] = useState<Info | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInfo(null); setPosts([]); setPage(0);
    loadProfile(userId, me).then(setInfo).catch(e => toast(errorText(e)));
    void next(0, true);
  }, [userId]);

  const next = async (n: number, reset = false) => {
    setBusy(true);
    try { const r = await loadUserPosts(userId, n); setPosts(l => reset ? r.posts : [...l, ...r.posts]); setMore(r.more); setPage(n + 1); }
    catch (e) { toast(errorText(e)); }
    finally { setBusy(false); }
  };

  const follow = async () => {
    if (!me) return go("signin");
    if (!info) return;
    const on = !info.iFollow;
    setInfo({ ...info, iFollow: on, followers: info.followers + (on ? 1 : -1) });
    try { await setFollow(me, userId, on); } catch (e) { setInfo(info); toast(errorText(e)); }
  };

  const signOut = async () => { await supabase.auth.signOut(); forgetAll(); go("signin"); };

  return (
    <section>
      {!mine && <div class="bar"><Back /></div>}
      {!info ? <Spinner /> : !info.profile ? <p class="muted center">This account isn't available.</p> : (
        <div class="profile">
          <div class="row">
            <Avatar p={info.profile} size={76} />
            <div class="stats">
              <div><b>{count(info.posts)}</b><small>Posts</small></div>
              <div><b>{count(info.followers)}</b><small>Followers</small></div>
              <div><b>{count(info.following)}</b><small>Following</small></div>
            </div>
          </div>
          <Name p={info.profile} />
          {info.profile.username && <div class="muted">@{info.profile.username}</div>}
          {info.profile.bio && <p class="bio">{info.profile.bio}</p>}
          {mine
            ? <><DataSaver /><button class="btn ghost wide" onClick={signOut}>Sign out</button></>
            : <div class="row two">
                <button class={info.iFollow ? "btn ghost" : "btn"} onClick={follow}>{info.iFollow ? "Following" : "Follow"}</button>
                <button class="btn ghost" onClick={() => (me ? go(`chat/${userId}`) : go("signin"))}>Message</button>
              </div>}
        </div>
      )}
      <div class="grid">{posts.map(p => <Tile key={p.id} p={p} />)}</div>
      <div class="end">{busy ? <Spinner /> : more ? <button class="btn ghost" onClick={() => next(page)}>Show more</button> : null}</div>
      {!busy && info?.profile && !posts.length && <p class="muted center">No posts yet.</p>}
    </section>
  );
}
