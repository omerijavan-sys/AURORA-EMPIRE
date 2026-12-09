import { useEffect, useRef, useState } from "preact/hooks";
import { loadMessages, newerMessages, markRead, sendMessage, type Msg } from "../lib/chat";
import { profilesFor, type Profile } from "../lib/api";
import { shrinkPhoto, uploadMedia } from "../lib/media";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, timeAgo, errorText } from "../lib/ui";
import { Avatar, Name, Back, Spinner } from "./bits";

// New messages are checked often right after activity, then less and less while the chat is quiet,
// and not at all while the app is in the background: far less data than an always-open connection.
const FAST = 4000, SLOW = 20000;

function Bubble({ m, mine }: { m: Msg; mine: boolean }) {
  const [show, setShow] = useState(false);
  if (m.deleted_at) return <div class={`bubble ${mine ? "mine" : ""} gone`}>Deleted message</div>;
  return (
    <div class={`bubble ${mine ? "mine" : ""}`}>
      {m.media_url && m.media_type === "image" && (show
        ? <img src={m.media_url} alt="" decoding="async" />
        : <button class="link" onClick={() => setShow(true)}>📷 Show photo</button>)}
      {m.media_url && m.media_type && m.media_type !== "image" && <a class="link" href={m.media_url} target="_blank" rel="noopener">📎 Open {m.media_type}</a>}
      {(!m.media_url || !/^(📷|🎥|🎤)/.test(m.content)) && m.content && <p>{m.content}</p>}
      <small>{timeAgo(m.created_at)}{mine && m.read ? " · Seen" : ""}</small>
    </div>
  );
}

export default function ChatView({ other }: { other: string }) {
  const me = myId();
  const [who, setWho] = useState<Profile | null>(null);
  const [list, setList] = useState<Msg[] | null>(null);
  const [older, setOlder] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<Msg[]>([]);
  const wait = useRef(FAST);
  const bottom = useRef<HTMLDivElement>(null);

  const put = (l: Msg[]) => { listRef.current = l; setList(l); };
  const add = (rows: Msg[]) => {
    const known = new Set(listRef.current.map(m => m.id));
    const fresh = rows.filter(m => !known.has(m.id));
    if (fresh.length) { put([...listRef.current, ...fresh]); setTimeout(() => bottom.current?.scrollIntoView(), 0); }
    return fresh;
  };

  useEffect(() => {
    if (!me) return;
    profilesFor([other]).then(f => setWho(f(other)));
    loadMessages(me, other).then(r => { put(r.messages); setOlder(r.older); setTimeout(() => bottom.current?.scrollIntoView(), 0); void markRead(me, other); })
      .catch(e => { toast(errorText(e)); put([]); });

    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden && listRef.current) {
        const last = listRef.current[listRef.current.length - 1];
        try {
          const fresh = add(await newerMessages(me, other, last?.created_at ?? new Date(0).toISOString()));
          if (fresh.some(m => m.sender_id === other)) { wait.current = FAST; void markRead(me, other); }
          else wait.current = Math.min(SLOW, wait.current * 1.5);
        } catch { wait.current = SLOW; }
      }
      timer = setTimeout(tick, wait.current);
    };
    timer = setTimeout(tick, FAST);
    const wake = () => { if (!document.hidden) { clearTimeout(timer); wait.current = FAST; void tick(); } };
    document.addEventListener("visibilitychange", wake);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [me, other]);

  const earlier = async () => {
    if (!me || !listRef.current.length) return;
    const r = await loadMessages(me, other, listRef.current[0].created_at);
    put([...r.messages, ...listRef.current]); setOlder(r.older);
  };

  const send = async (e: Event) => {
    e.preventDefault();
    const content = text.trim().slice(0, 4000);
    if (!me || !content) return;
    setSending(true); setText("");
    try { add([await sendMessage(me, other, content)]); wait.current = FAST; }
    catch (err) { setText(content); toast("Message not sent. Try again."); }
    finally { setSending(false); }
  };

  const photo = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0]; input.value = "";
    if (!me || !f) return;
    if (!f.type.startsWith("image/")) return toast("Choose a photo");
    setSending(true);
    try { const url = await uploadMedia(me, await shrinkPhoto(f)); add([await sendMessage(me, other, "📷 Photo", { url, type: "image" })]); }
    catch (err) { toast(errorText(err)); }
    finally { setSending(false); }
  };

  if (!me) { go("signin"); return null; }
  return (
    <section class="chat">
      <div class="bar">
        <Back />
        <button class="who" onClick={() => go(`u/${other}`)}><Avatar p={who} size={34} /><Name p={who} /></button>
      </div>
      <div class="msgs">
        {older && <button class="btn small ghost" onClick={earlier}>Earlier messages</button>}
        {list === null ? <Spinner /> : !list.length ? <p class="muted center">Say hello 👋</p> : list.map(m => <Bubble key={m.id} m={m} mine={m.sender_id === me} />)}
        <div ref={bottom} />
      </div>
      <form class="say" onSubmit={send}>
        <label class="attach" aria-label="Send a photo"><input type="file" accept="image/*" onChange={photo} hidden />📷</label>
        <input value={text} onInput={e => setText(e.currentTarget.value)} placeholder="Message" maxLength={4000} />
        <button class="btn small" disabled={sending || !text.trim()}>Send</button>
      </form>
    </section>
  );
}
