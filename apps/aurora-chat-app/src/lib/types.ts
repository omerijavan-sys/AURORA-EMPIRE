export interface Profile {
  id: string;
  username: string | null;
  display_name: string;
  about: string | null;
  avatar_url: string | null;
  is_verified?: boolean;
  accent_color: string;
  last_seen: string;
  hide_last_seen?: boolean;
  mutual?: boolean;
  /** Only on your own profile. */
  privacy?: Privacy;
}

export type Audience = "everyone" | "contacts" | "nobody";
export interface Privacy {
  photo?: Audience;
  about?: Audience;
  groups?: Audience;
  read_receipts?: boolean;
}

export type Role = "member" | "admin" | "owner";

export interface Member {
  user_id: string;
  role: Role | string;
  last_read_at: string;
  last_delivered_at: string;
  pinned?: boolean;
  muted?: boolean;
  archived?: boolean;
  profile: Profile | null;
}

export interface Reaction {
  user_id: string;
  emoji: string;
}

export type MessageKind = "text" | "image" | "video" | "audio" | "document" | "system";

export interface MediaMeta {
  name?: string;
  size?: number;
  mime?: string;
  duration?: number;
  waveform?: number[];
  width?: number;
  height?: number;
  forwarded?: boolean;
  /** Sealed text, see lib/e2e.ts. */
  e2e?: import("./e2e").Sealed;
  /** Preview of the first link in the text. */
  link?: LinkPreview;
  /** A poll; the message body is the question. */
  poll?: { options?: string[]; multi?: boolean; sealed?: boolean };
  location?: { lat?: number; lng?: number; accuracy?: number; sealed?: boolean };
  contact?: { id?: string; name?: string; username?: string | null; sealed?: boolean };
  /** In encrypted chats: link, poll, location and contact, sealed together as JSON. */
  extra_e2e?: import("./e2e").Sealed;
  /** Photo or video that can be opened once. */
  view_once?: boolean;
  /** A big emoji sent as a sticker. */
  sticker?: boolean;
}

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  site?: string;
  /** Small JPEG data URL. */
  image?: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: MessageKind;
  body: string | null;
  media_path: string | null;
  media_meta: MediaMeta;
  reply_to_id: string | null;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  /** Set when the chat has disappearing messages on. */
  expires_at?: string | null;
  reactions: Reaction[];
  starred?: boolean;
  /** Poll votes: who chose which option. */
  votes?: { user_id: string; option: number }[];
  /** View-once media this person already opened (or, for the sender, that someone opened). */
  opened?: boolean;
  /** Only on the sender's own copy while it is uploading or failed. */
  pending?: boolean;
  failed?: boolean;
  localUrl?: string;
  /** End-to-end encrypted (1:1 chats). */
  encrypted?: boolean;
  /** Encrypted for a key this device doesn't have. */
  unreadable?: boolean;
}

export interface Conversation {
  id: string;
  is_group: boolean;
  title: string | null;
  avatar_url: string | null;
  accent_color: string;
  wallpaper: string | null;
  last_message_at: string;
  /** Disappearing messages timer in seconds, or null when off. */
  disappear_after?: number | null;
  /** A message request: the person who still has to accept, or null once they have. */
  pending_for?: string | null;
  request_sent?: boolean;
  declined?: boolean;
  members: Member[];
  last?: Message | null;
  unread?: number;
}

export interface Status {
  id: string;
  user_id: string;
  kind: "text" | "photo" | "video";
  body: string | null;
  bg_gradient: string | null;
  media_path: string | null;
  created_at: string;
  expires_at: string;
  viewed?: boolean;
  localUrl?: string;
}

export interface StatusGroup {
  profile: Profile;
  items: Status[];
}

export interface StatusViewer {
  viewer_id: string;
  viewed_at: string;
  profile: Profile | null;
}

export interface Call {
  id: string;
  conversation_id: string;
  caller_id: string;
  /** Empty for a group call. */
  callee_id: string | null;
  video: boolean;
  status: "ringing" | "accepted" | "declined" | "missed" | "ended" | "busy" | string;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
}

export interface Signal {
  id?: string;
  call_id: string;
  conversation_id: string;
  from_user: string;
  to_user: string;
  type: "ring" | "accept" | "decline" | "busy" | "offer" | "answer" | "ice" | "end" | string;
  payload: Record<string, unknown>;
  created_at?: string;
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SendInput {
  kind: MessageKind;
  body?: string | null;
  file?: Blob;
  meta?: MediaMeta;
  reply_to_id?: string | null;
}

export interface ConvHandlers {
  onMessage(m: Message): void;
  onMessageUpdate(m: Message): void;
  onReactions(messageId: string, reactions: Reaction[]): void;
  onReceipts(members: Member[]): void;
  onTyping(userId: string, typing: boolean): void;
  onPins?(): void;
  onVotes?(messageId: string, votes: { user_id: string; option: number }[]): void;
}
