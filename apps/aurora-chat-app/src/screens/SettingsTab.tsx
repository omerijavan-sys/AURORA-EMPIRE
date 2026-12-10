// Settings: profile, accent colour, privacy and account.
import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { AtSign, Bell, Check, ChevronRight, Database, Eye, Globe, Lock, LogOut, Music2, Palette, ShieldCheck, Star, UserCog } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Profile } from "../lib/types";
import { Avatar, Button, Sheet, SPRING, Spinner } from "../components/ui";
import { TabHeader } from "../components/TabHeader";
import { disablePush, enablePush, pushState, type PushState } from "../lib/push";
import { PrivacySheet } from "../components/PrivacySheet";
import { StarredSheet } from "../components/StarredSheet";
import { Appearance, LanguageSheet, LANGS, SoundsSheet } from "../components/DeviceSettings";
import { usePrefs } from "../lib/prefs";
import { t } from "../lib/i18n";

const ACCENTS = ["#e0354b", "#d4a24c", "#2b8cff", "#00c9a7", "#b46bff", "#ff6a3d"];

// The phone and email verification panel is built separately (apps/aurora-chat-web) as phone-verify.js.
const VERIFY_PANEL = "/chat/assets/phone-verify.js";
const mountVerify = (el: HTMLDivElement | null) => {
  if (el) import(/* @vite-ignore */ VERIFY_PANEL).then((m: { mount(el: HTMLElement): void }) => m.mount(el)).catch(() => undefined);
};

export function SettingsTab() {
  const { me, setMe, signOut, toast, openChat } = useApp();
  const [privacy, setPrivacy] = useState(false);
  const [starred, setStarred] = useState(false);
  const [sounds, setSounds] = useState(false);
  const [language, setLanguage] = useState(false);
  const { lang } = usePrefs();
  const [editing, setEditing] = useState(false);
  const [about, setAbout] = useState(me.about ?? "");
  const [saving, setSaving] = useState(false);
  const [push, setPush] = useState<PushState>("off");
  useEffect(() => {
    void pushState().then(setPush);
  }, []);
  const togglePush = async (on: boolean) => {
    try {
      if (on) await enablePush();
      else await disablePush();
      setPush(await pushState());
      toast(on ? t("Notifications on") : t("Notifications off"));
    } catch (e) {
      setPush(await pushState());
      toast((e as Error).message);
    }
  };

  const save = async (patch: Partial<Profile>) => {
    setSaving(true);
    try {
      setMe(await backend.updateProfile(patch));
      toast(t("Saved"));
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <TabHeader title={t("Settings")} />
      <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-28 pt-1 no-scrollbar">
        <motion.button whileTap={{ scale: 0.98 }} transition={SPRING} onClick={() => setEditing(true)} className="glass flex w-full items-center gap-4 rounded-[26px] p-4 text-left">
          <Avatar name={me.display_name} color={me.accent_color} size={64} src={me.avatar_url} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-semibold">{me.display_name}</p>
            <p className="truncate text-sm text-white/55">{me.about}</p>
            {me.username && <p className="text-sm text-gold-glow">@{me.username}</p>}
          </div>
          <ChevronRight size={18} className="text-white/35" />
        </motion.button>
        <Group>
          <Appearance />
        </Group>
        <Group>
          <div className="flex items-center gap-3 px-4 py-3">
            <Palette size={19} className="text-gold-glow" />
            <span className="flex-1">{t("Accent colour")}</span>
            <div className="flex gap-1.5">
              {ACCENTS.map((c) => (
                <button
                  key={c}
                  onClick={() => void save({ accent_color: c })}
                  aria-label={`Accent ${c}`}
                  className="grid h-7 w-7 place-items-center rounded-full"
                  style={{ background: c, boxShadow: me.accent_color === c ? `0 0 12px ${c}` : "none" }}
                >
                  {me.accent_color === c && <Check size={14} />}
                </button>
              ))}
            </div>
          </div>
          {push === "unsupported" || push === "blocked" ? (
            <Info icon={<Bell size={19} className="text-gold-glow" />} label={t("Notifications")} value={push === "blocked" ? t("Blocked in browser") : t("Not supported here")} />
          ) : (
            <Toggle icon={<Bell size={19} className="text-gold-glow" />} label={t("Notifications")} on={push === "on"} onChange={(v) => void togglePush(v)} />
          )}
          <Nav icon={<Music2 size={19} className="text-gold-glow" />} label={t("Sounds")} onClick={() => setSounds(true)} />
          <Nav icon={<Globe size={19} className="text-gold-glow" />} label={t("App language")} value={LANGS.find((l) => l.v === lang)?.native} onClick={() => setLanguage(true)} />
          {backend.v3 ? (
            <>
              <Nav icon={<UserCog size={19} className="text-gold-glow" />} label={t("Privacy")} onClick={() => setPrivacy(true)} />
              <Nav icon={<Star size={19} className="text-gold-glow" />} label={t("Starred messages")} onClick={() => setStarred(true)} />
            </>
          ) : (
            <Toggle icon={<Eye size={19} className="text-gold-glow" />} label={t("Hide last seen")} on={!!me.hide_last_seen} onChange={(v) => void save({ hide_last_seen: v })} />
          )}
        </Group>
        <Group>
          <Info icon={<Lock size={19} className="text-emerald-300" />} label={t("Row-level security")} value={t("On")} />
          <Info icon={<ShieldCheck size={19} className="text-emerald-300" />} label={t("Contact discovery")} value={t("SHA-256 hashed")} />
          <Info icon={<AtSign size={19} className="text-gold-glow" />} label={t("Primegram account")} value={me.username ? `@${me.username}` : t("Linked")} />
          <Info icon={<Database size={19} className="text-white/60" />} label={t("Backend")} value="Primegram" />
        </Group>
        <div ref={mountVerify} />
        <Button variant="danger" className="w-full" onClick={() => void signOut()}>
          <span className="flex items-center justify-center gap-2">
            <LogOut size={17} />
            {t("Log out")}
          </span>
        </Button>
        <p className="pt-2 text-center text-[0.6875rem] text-white/30">{t("Aurora Chat · by AURORA EMPIRE · Made in Kenya")} 🇰🇪</p>
      </div>
      <PrivacySheet open={privacy} onClose={() => setPrivacy(false)} />
      <SoundsSheet open={sounds} onClose={() => setSounds(false)} />
      <LanguageSheet open={language} onClose={() => setLanguage(false)} />
      <StarredSheet
        open={starred}
        onClose={() => setStarred(false)}
        onPick={(m) => {
          setStarred(false);
          sessionStorage.setItem("aurora-jump", m.id);
          openChat(m.conversation_id);
        }}
      />
      <Sheet open={editing} onClose={() => setEditing(false)} title={t("Edit profile")}>
        <div className="space-y-3">
          <Field label={t("About")}>
            <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={140} className="h-full w-full bg-transparent" />
          </Field>
          <p className="text-xs text-white/40">{t("Your name, @username, photo and verified badge come from Primegram — edit them there.")}</p>
          <Button
            className="w-full"
            disabled={saving}
            onClick={async () => {
              if (await save({ about: about.trim() })) setEditing(false);
            }}
          >
            {saving ? <Spinner /> : t("Save")}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

export function Group({ children }: { children: ReactNode }) {
  return <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-[24px]">{children}</div>;
}

function Nav({ icon, label, value, onClick }: { icon: ReactNode; label: string; value?: string; onClick(): void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
      {icon}
      <span className="flex-1">{label}</span>
      {value && <span className="text-sm text-white/50">{value}</span>}
      <ChevronRight size={18} className="text-white/35" />
    </button>
  );
}

export function Info({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      {icon}
      <span className="flex-1">{label}</span>
      <span className="text-sm text-white/50">{value}</span>
    </div>
  );
}

export function Toggle({ icon, label, on, onChange }: { icon: ReactNode; label: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <button onClick={() => onChange(!on)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
      {icon}
      <span className="flex-1">{label}</span>
      <span className={`relative h-7 w-12 rounded-full transition-colors ${on ? "bg-crimson shadow-[0_0_12px_rgba(224,53,75,.6)]" : "bg-white/15"}`}>
        <motion.span layout transition={SPRING} className={`absolute top-0.5 h-6 w-6 rounded-full bg-snow shadow ${on ? "right-0.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-white/45">{label}</span>
      <span className="glass-soft flex h-12 items-center gap-1 rounded-2xl px-4">{children}</span>
    </label>
  );
}
