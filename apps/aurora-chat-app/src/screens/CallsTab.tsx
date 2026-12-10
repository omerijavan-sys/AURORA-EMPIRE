// Calls: the call history, with a button to call back.
import { motion } from "motion/react";
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from "lucide-react";
import { useApp } from "../lib/ctx";
import { clock, shortWhen } from "../lib/util";
import { Avatar, IconButton, SPRING } from "../components/ui";
import { TabHeader } from "../components/TabHeader";
import { t } from "../lib/i18n";

export function CallsTab() {
  const { me, calls, convs, startCall } = useApp();
  return (
    <div className="flex h-full flex-col">
      <TabHeader title={t("Calls")} />
      <div className="flex-1 overflow-y-auto px-2 pb-28 no-scrollbar">
        {calls.map((c) => {
          const conv = convs.find((x) => x.id === c.conversation_id);
          // A group call has no callee: show the group.
          const group = c.callee_id === null;
          const otherId = c.caller_id === me.id ? c.callee_id : c.caller_id;
          const person = conv?.members.find((m) => m.user_id === otherId)?.profile;
          const other = group && conv ? { display_name: conv.title ?? t("Group"), accent_color: conv.accent_color, avatar_url: conv.avatar_url } : person;
          if (!conv || !other) return null;
          const out = c.caller_id === me.id;
          const missed = c.status === "missed" || c.status === "declined";
          const length = c.answered_at && c.ended_at ? (new Date(c.ended_at).getTime() - new Date(c.answered_at).getTime()) / 1000 : null;
          const Icon = missed && !out ? PhoneMissed : out ? PhoneOutgoing : PhoneIncoming;
          return (
            <motion.div
              key={c.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING}
              className="flex items-center gap-3 rounded-[22px] px-3 py-2.5 hover:bg-white/[0.04]"
            >
              <Avatar name={other.display_name} color={other.accent_color} size={50} src={other.avatar_url} group={group} />
              <div className="min-w-0 flex-1">
                <p className={`truncate font-semibold ${missed && !out ? "text-crimson-glow text-led" : ""}`}>{other.display_name}</p>
                <p className="flex items-center gap-1.5 text-[0.8125rem] text-white/50">
                  <Icon size={14} className={missed ? "text-crimson-glow" : "text-emerald-300"} />
                  {group ? (c.video ? t("Group video") : t("Group voice")) : c.video ? t("Video") : t("Voice")} · {shortWhen(c.started_at)}
                  {length ? ` · ${clock(length)}` : ""}
                </p>
              </div>
              <IconButton label={c.video ? t("Video call") : t("Voice call")} onClick={() => void startCall(conv, c.video)} glow={c.video ? "gold" : "crimson"}>
                {c.video ? <Video size={21} /> : <Phone size={19} />}
              </IconButton>
            </motion.div>
          );
        })}
        {!calls.length && <p className="px-4 py-12 text-center text-sm text-white/40">{t("No calls yet. Open a chat and tap the phone or video icon.")}</p>}
      </div>
    </div>
  );
}
