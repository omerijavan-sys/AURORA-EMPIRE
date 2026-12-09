import { useEffect, useState } from "preact/hooks";
import { loadPost, loadComments, addComment, type Post, type Comment } from "../lib/api";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, timeAgo, errorText } from "../lib/ui";
import PostCard from "./PostCard";
import { Avatar, Name, Back, Spinner } from "./bits";

export default function PostView({ id }: { id: string }) {
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const me = myId();

  useEffect(() => {
    setPost(undefined); setComments(null);
    loadPost(id, me).then(setPost).catch(e => { toast(errorText(e)); setPost(null); });
    loadComments(id).then(setComments).catch(() => setComments([]));
  }, [id]);

  const send = async (e: Event) => {
    e.preventDefault();
    const content = text.trim().slice(0, 1000);
    if (!content) return;
    if (!me) return toast("Sign in to comment");
    setSending(true);
    try { const c = await addComment(id, me, content); setComments(l => [...(l ?? []), c]); setText(""); if (post) post.comments = (post.comments ?? 0) + 1; }
    catch (err) { toast(errorText(err)); }
    finally { setSending(false); }
  };

  return (
    <section>
      <div class="bar"><Back /><b>Post</b></div>
      {post === undefined ? <Spinner /> : post === null ? <p class="muted center">This post isn't available.</p> : (
        <>
          <PostCard post={post} full onGone={() => go("feed")} />
          <div class="comments">
            <h2>Comments</h2>
            {comments === null ? <Spinner /> : !comments.length ? <p class="muted">No comments yet.</p> : comments.map(c => (
              <div key={c.id} class="comment">
                <button onClick={() => go(`u/${c.user_id}`)}><Avatar p={c.profile} size={30} /></button>
                <div><Name p={c.profile} /> <small class="muted">{timeAgo(c.created_at)}</small><p>{c.content}</p></div>
              </div>
            ))}
            {post.allow_comments !== false && (me
              ? <form class="say" onSubmit={send}><input value={text} onInput={e => setText(e.currentTarget.value)} placeholder="Add a comment" maxLength={1000} /><button class="btn small" disabled={sending || !text.trim()}>Send</button></form>
              : <button class="btn ghost" onClick={() => go("signin")}>Sign in to comment</button>)}
          </div>
        </>
      )}
    </section>
  );
}
