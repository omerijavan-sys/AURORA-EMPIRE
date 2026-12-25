// Privacy settings, like WhatsApp's: who sees your photo and about, who can add you to groups,
// read receipts, last seen, and the people you blocked.
import { useEffect, useState, type ReactNode } from "react";
import { Ban, CheckCheck, Eye, Image, Info, Users } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Audience, Privacy, Profile } from "../lib/types";
import { Avatar, Sheet } from "./ui";
import { Toggle } from "../screens/SettingsTab";
import { t } from "../lib/i18n";

const AUDIENCES: { v: Audience; label: string }[] = [
  { v: "everyone", label: "Everyone" },
  { v: "contacts", label: "My contacts" },
  { v: "nobody", label: "Nobody" },
];

export function PrivacySheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { me, setMe, toast, blocked, refreshBlocked } = useApp();
  const p: Privacy = me.privacy ?? {};
  const [people, setPeople] = useState<Profile[]>([]);
  useEffect(() => {
    if (open) void backend.profiles([...blocked]).then(setPeople);
  }, [open, blocked]);

  const save = async (patch: Partial<Profile>) => {
    try {
      setMe(await backend.updateProfile(patch));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const set = (k: keyof Privacy, v: Audience | boolean) => void save({ privacy: { ...p, [k]: v } });

  return (
    <Sheet open={open} onClose={onClose} title={t("Privacy")}>
      <div className="space-y-4">
        <p className="text-[0.78125rem] text-white/50">{t("“My contacts” means people you follow on Primegram or already chat with one-to-one.")}</p>
        <Choice icon={<Image size={18} />} label={t("Profile photo")} value={p.photo ?? "everyone"} onChange={(v) => set("photo", v)} note={t("Your Primegram profile photo is still public on Primegram.")} />
        <Choice icon={<Info size={18} />} label={t("About")} value={p.about ?? "everyone"} onChange={(v) => set("about", v)} />
        <Choice icon={<Users size={18} />} label={t("Who can add me to groups")} value={p.groups === "nobody" ? "nobody" : "contacts"} onChange={(v) => set("groups", v)} hide="everyone" note={t("Others can still send you an invite link.")} />
        <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-[20px]">
          <Toggle
            icon={<CheckCheck size={18} className="text-gold-glow" />}
            label={t("Read receipts")}
            on={p.read_receipts !== false}
            onChange={(v) => set("read_receipts", v)}
          />
          <p className="px-4 pb-3 text-[0.75rem] text-white/45">
            {t("If you turn this off, you won't see read receipts from others either. Groups always show them.")}
          </p>
          <Toggle icon={<Eye size={18} className="text-gold-glow" />} label={t("Hide last seen")} on={!!me.hide_last_seen} onChange={(v) => void save({ hide_last_seen: v })} />
        </div>
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-white/45">
            <Ban size={13} /> {t("Blocked")} · {blocked.size}
          </p>
          {people.length === 0 ? (
            <p className="text-[0.8125rem] text-white/45">{t("You haven't blocked anyone.")}</p>
          ) : (
            <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-[20px]">
              {people.map((b) => (
                <div key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                  <Avatar name={b.display_name} color={b.accent_color} size={36} src={b.avatar_url} />
                  <span className="min-w-0 flex-1 truncate">{b.display_name}</span>
                  <button
                    onClick={() =>
                      void backend
                        .unblock(b.id)
                        .then(() => {
                          refreshBlocked();
                          toast(t("{name} unblocked", { name: b.display_name }));
                        })
                        .catch((e: Error) => toast(e.message))
                    }
                    className="rounded-full bg-white/10 px-3 py-1.5 text-[0.8125rem]"
                  >
                    {t("Unblock")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function Choice({ icon, label, value, onChange, note, hide }: { icon: ReactNode; label: string; value: Audience; onChange(v: Audience): void; note?: string; hide?: Audience }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-[0.875rem] font-medium">
        <span className="text-gold-glow">{icon}</span>
        {label}
      </p>
      <div className={`glass-soft grid gap-1 rounded-2xl p-1 ${hide ? "grid-cols-2" : "grid-cols-3"}`} role="radiogroup" aria-label={label}>
        {AUDIENCES.filter((a) => a.v !== hide).map((a) => (
          <button
            key={a.v}
            role="radio"
            aria-checked={value === a.v}
            onClick={() => value !== a.v && onChange(a.v)}
            className={`rounded-xl px-2 py-2 text-[0.8125rem] transition-colors ${value === a.v ? "bg-crimson font-semibold text-snow" : "text-white/60"}`}
          >
            {t(a.label)}
          </button>
        ))}
      </div>
      {note && <p className="mt-1.5 text-[0.71875rem] text-white/40">{note}</p>}
    </div>
  );
}
