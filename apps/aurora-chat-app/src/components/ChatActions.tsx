// What you can do with a chat from the list (hold or right-click a row): pin, mute, block, leave.
import { Archive, ArchiveRestore, BellOff, Bell, Ban, LogOut, Pin, PinOff } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, myRow, useApp } from "../lib/ctx";
import type { Conversation } from "../lib/types";
import { Sheet } from "./ui";
import { t } from "../lib/i18n";

export const MAX_PINS = 3;

export function useChatFlags() {
  const { me, convs, refresh, toast } = useApp();
  return async (c: Conversation, flags: { pinned?: boolean; muted?: boolean; archived?: boolean }) => {
    if (flags.pinned && convs.filter((x) => myRow(x, me.id)?.pinned).length >= MAX_PINS) {
      toast(t("You can pin up to {n} chats", { n: MAX_PINS }));
      return;
    }
    try {
      await backend.setChatFlags(c.id, flags);
      refresh();
      toast(
        flags.archived !== undefined
          ? flags.archived ? t("Chat archived") : t("Chat unarchived")
          : flags.pinned !== undefined
            ? flags.pinned ? t("Chat pinned") : t("Chat unpinned")
            : flags.muted ? t("Notifications muted") : t("Notifications on"),
      );
    } catch (e) {
      toast((e as Error).message);
    }
  };
}

export function ChatActions({ c, onClose }: { c: Conversation | null; onClose(): void }) {
  const { me, blocked, refreshBlocked, refresh, toast, openChat, activeChat } = useApp();
  const setFlags = useChatFlags();
  const mine = c ? myRow(c, me.id) : undefined;
  const face = c ? chatFace(c, me.id) : null;
  const other = face?.other;
  const isBlocked = !!other && blocked.has(other.id);

  const run = (fn: () => Promise<void> | void) => async () => {
    onClose();
    await fn();
  };

  return (
    <Sheet open={!!c} onClose={onClose} title={face?.name}>
      {c && (
        <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
          <Row icon={mine?.pinned ? <PinOff size={19} /> : <Pin size={19} />} label={mine?.pinned ? t("Unpin chat") : t("Pin chat")} onClick={run(() => setFlags(c, { pinned: !mine?.pinned }))} />
          <Row icon={mine?.muted ? <Bell size={19} /> : <BellOff size={19} />} label={mine?.muted ? t("Unmute notifications") : t("Mute notifications")} onClick={run(() => setFlags(c, { muted: !mine?.muted }))} />
          <Row
            icon={mine?.archived ? <ArchiveRestore size={19} /> : <Archive size={19} />}
            label={mine?.archived ? t("Unarchive chat") : t("Archive chat")}
            onClick={run(() => setFlags(c, mine?.archived ? { archived: false } : { archived: true, pinned: false }))}
          />
          {other && (
            <Row
              icon={<Ban size={19} />}
              label={isBlocked ? t("Unblock {name}", { name: other.display_name }) : t("Block {name}", { name: other.display_name })}
              danger={!isBlocked}
              onClick={run(async () => {
                try {
                  if (isBlocked) await backend.unblock(other.id);
                  else await backend.block(other.id);
                  refreshBlocked();
                  toast(isBlocked ? t("Unblocked") : t("{name} is blocked", { name: other.display_name }));
                } catch (e) {
                  toast((e as Error).message);
                }
              })}
            />
          )}
          {c.is_group && (
            <Row
              icon={<LogOut size={19} />}
              label={t("Exit group")}
              danger
              onClick={run(async () => {
                try {
                  await backend.leaveGroup(c.id);
                  if (activeChat === c.id) openChat(null);
                  refresh();
                  toast(t("You left the group"));
                } catch (e) {
                  toast((e as Error).message);
                }
              })}
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

export function Row({ icon, label, onClick, danger, hint }: { icon: React.ReactNode; label: string; onClick(): void; danger?: boolean; hint?: string }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-white/[0.04] ${danger ? "text-red-300" : ""}`}>
      <span className={danger ? "" : "text-gold-glow"}>{icon}</span>
      <span className="flex-1">{label}</span>
      {hint && <span className="text-sm text-white/45">{hint}</span>}
    </button>
  );
}
