import { createContext, useContext } from "react";
import type { Call, Conversation, Profile, StatusGroup } from "./types";
import { t } from "./i18n";

export interface AppState {
  me: Profile;
  setMe(p: Profile): void;
  convs: Conversation[];
  refresh(): void;
  online: Set<string>;
  activeChat: string | null;
  openChat(id: string | null): void;
  toast(text: string): void;
  statuses: StatusGroup[];
  refreshStatuses(): void;
  calls: Call[];
  refreshCalls(): void;
  setAccent(c: string | null): void;
  blocked: Set<string>;
  refreshBlocked(): void;
  signOut(): Promise<void>;
}

export interface AppCtx extends AppState {
  startCall(conv: Conversation, video: boolean): Promise<void>;
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw Error("AppCtx missing");
  return v;
}

/** How a chat shows up: the group's name, or the other person's. */
export function chatFace(c: Conversation, myId: string) {
  if (c.is_group) return { name: c.title ?? t("Group"), color: c.accent_color, other: null, avatar: c.avatar_url };
  const other = c.members.find((m) => m.user_id !== myId)?.profile ?? null;
  return {
    name: other?.display_name ?? t("Unknown"),
    color: other?.accent_color ?? c.accent_color,
    other,
    avatar: other?.avatar_url ?? null,
  };
}

/** Your own membership row in a chat: your role, and whether you pinned or muted it. */
export function myRow(c: Conversation, myId: string) {
  return c.members.find((m) => m.user_id === myId);
}

export const isAdmin = (c: Conversation, myId: string) => ["owner", "admin"].includes(String(myRow(c, myId)?.role));
