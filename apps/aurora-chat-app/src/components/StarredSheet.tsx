// Starred messages: everything you starred, or just this chat's, newest first. Tap one to jump to it.
import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, useApp } from "../lib/ctx";
import { preview } from "../lib/preview";
import type { Message } from "../lib/types";
import { dayLabel, timeOf } from "../lib/util";
import { Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

export function StarredSheet({ open, onClose, conv, onPick }: { open: boolean; onClose(): void; conv?: string; onPick(m: Message): void }) {
  const { me, convs, toast } = useApp();
  const [list, setList] = useState<Message[] | null>(null);
  useEffect(() => {
    if (!open) return;
    setList(null);
    backend
      .listStarred()
      .then((all) => setList(conv ? all.filter((m) => m.conversation_id === conv) : all))
      .catch((e: Error) => {
        toast(e.message);
        setList([]);
      });
  }, [open, conv, toast]);

  const who = (m: Message) => {
    const c = convs.find((x) => x.id === m.conversation_id);
    const sender = m.sender_id === me.id ? t("You") : (c?.members.find((x) => x.user_id === m.sender_id)?.profile?.display_name ?? t("Someone"));
    return conv || !c ? sender : `${sender} · ${chatFace(c, me.id).name}`;
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("Starred messages")}>
      {!list ? (
        <div className="grid h-32 place-items-center">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <div className="py-8 text-center text-sm text-white/50">
          <Star size={28} className="mx-auto mb-3 text-white/30" />
          {t("Hold a message and tap Star to find it here later.")}
        </div>
      ) : (
        <div className="max-h-[60dvh] space-y-1 overflow-y-auto no-scrollbar">
          {list.map((m) => (
            <button key={m.id} onClick={() => onPick(m)} className="w-full rounded-2xl px-3 py-2.5 text-left hover:bg-white/[0.05]">
              <span className="flex items-center gap-2 text-[0.75rem] text-white/50">
                <span className="min-w-0 flex-1 truncate font-medium text-gold-glow">{who(m)}</span>
                {dayLabel(m.created_at)} {timeOf(m.created_at)}
              </span>
              <span className="mt-0.5 line-clamp-2 block text-[0.90625rem]">{preview(m)}</span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
