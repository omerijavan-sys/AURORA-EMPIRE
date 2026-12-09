import { useEffect, useState } from "preact/hooks";
import { loadChats, type Chat } from "../lib/chat";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, timeAgo, errorText } from "../lib/ui";
import { Avatar, Name, Spinner } from "./bits";
import { keep, kept } from "../lib/store";

export default function Chats() {
  const me = myId();
  const copy = me ? kept<Chat[]>(`chats_${me}`) : null;
  const [chats, setChats] = useState<Chat[] | null>(copy?.value ?? null);
  useEffect(() => {
    if (!me || !navigator.onLine) return;
    loadChats(me).then(c => { setChats(c); keep(`chats_${me}`, c.slice(0, 30)); }).catch(e => { toast(errorText(e)); setChats(l => l ?? []); });
  }, [me]);

  if (!me) return <section class="screen"><p class="muted">Sign in to send messages.</p><button class="btn" onClick={() => go("signin")}>Sign in</button></section>;
  return (
    <section class="screen">
      <h1 class="title">Messages</h1>
      {chats === null ? <Spinner /> : !chats.length ? <p class="muted">No messages yet. Open someone's profile and tap Message.</p> :
        chats.map(c => (
          <button key={c.user_id} class={`chat-row${c.unread ? " unread" : ""}`} onClick={() => go(`chat/${c.user_id}`)}>
            <Avatar p={c.profile} size={48} />
            <span class="grow">
              <span class="row between"><Name p={c.profile} /><small class="muted">{timeAgo(c.at)}</small></span>
              <span class="row between"><small class="last">{c.mine ? "You: " : ""}{c.last}</small>{!!c.unread && <span class="count">{c.unread}</span>}</span>
            </span>
          </button>
        ))}
    </section>
  );
}
