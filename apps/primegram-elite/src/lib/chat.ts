import { supabase } from "./supabase";
import { profilesFor, blockedIds, type Profile } from "./api";

export type Msg = {
  id: string; sender_id: string; receiver_id: string; content: string; created_at: string; read: boolean;
  media_url: string | null; media_type: string | null; deleted_at: string | null; hidden_by: string[] | null;
};
export type Chat = { profile: Profile | null; user_id: string; last: string; at: string; unread: number; mine: boolean };

const MSG_COLS = "id,sender_id,receiver_id,content,created_at,read,media_url,media_type,deleted_at,hidden_by";

/** Chats list, from the newest 200 messages (the way Primegram X builds it). */
export async function loadChats(me: string): Promise<Chat[]> {
  const { data, error } = await supabase.from("messages").select("sender_id,receiver_id,content,created_at,read,media_type,deleted_at,hidden_by")
    .or(`sender_id.eq.${me},receiver_id.eq.${me}`).order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  const by = new Map<string, Chat>();
  for (const m of (data ?? []) as any[]) {
    if ((m.hidden_by ?? []).includes(me)) continue;
    const other = m.sender_id === me ? m.receiver_id : m.sender_id;
    if (!by.has(other)) by.set(other, {
      user_id: other, profile: null, at: m.created_at, mine: m.sender_id === me, unread: 0,
      last: m.deleted_at ? "Deleted message" : m.content || (m.media_type ? `📎 ${m.media_type}` : ""),
    });
    if (m.receiver_id === me && !m.read) by.get(other)!.unread++;
  }
  const hide = await blockedIds(me);
  const chats = [...by.values()].filter(c => !hide.has(c.user_id));
  const who = await profilesFor(chats.map(c => c.user_id));
  return chats.map(c => ({ ...c, profile: who(c.user_id) }));
}

/** How many messages wait for me. A count only: almost no data. */
export async function unreadCount(me: string) {
  const { count } = await supabase.from("messages").select("id", { count: "exact", head: true }).eq("receiver_id", me).eq("read", false);
  return count ?? 0;
}

const pair = (me: string, other: string) => `and(sender_id.eq.${me},receiver_id.eq.${other}),and(sender_id.eq.${other},receiver_id.eq.${me})`;
const shown = (me: string) => (m: Msg) => !(m.hidden_by ?? []).includes(me);

export async function loadMessages(me: string, other: string, before?: string) {
  let q = supabase.from("messages").select(MSG_COLS).or(pair(me, other)).order("created_at", { ascending: false }).limit(41);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as Msg[];
  return { messages: rows.slice(0, 40).reverse().filter(shown(me)), older: rows.length > 40 };
}

/** Only messages newer than the last one on screen: an empty answer when nothing is new. */
export async function newerMessages(me: string, other: string, after: string) {
  const { data, error } = await supabase.from("messages").select(MSG_COLS).or(pair(me, other)).gt("created_at", after)
    .order("created_at", { ascending: true }).limit(50);
  if (error) throw error;
  return ((data ?? []) as Msg[]).filter(shown(me));
}

export async function markRead(me: string, other: string) {
  await supabase.from("messages").update({ read: true }).eq("sender_id", other).eq("receiver_id", me).eq("read", false);
}

export async function sendMessage(me: string, other: string, content: string, media?: { url: string; type: "image" | "video" }) {
  const { data, error } = await supabase.from("messages")
    .insert({ sender_id: me, receiver_id: other, content, ...(media ? { media_url: media.url, media_type: media.type } : {}) })
    .select(MSG_COLS).single();
  if (error) throw error;
  return data as Msg;
}
