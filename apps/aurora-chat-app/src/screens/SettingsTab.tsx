// Settings: everything about your account, privacy, chats and this device, in searchable sections.
import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  Archive, BadgeCheck, Link2, Bell, Check, ChevronRight, DatabaseBackup, Download, Gauge, Globe, HelpCircle, KeyRound, Lock, LogOut, Music2, Palette,
  QrCode, Search, Send, ShieldCheck, Smartphone, Sparkles, Star, Trash, UserCog, UserRound, UserX, Wallet,
} from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Profile } from "../lib/types";
import { Avatar, Button, Sheet, SPRING, Spinner } from "../components/ui";
import { TabHeader } from "../components/TabHeader";
import { disablePush, enablePush, pushState, type PushState } from "../lib/push";
import { PrivacySheet } from "../components/PrivacySheet";
import { StarredSheet } from "../components/StarredSheet";
import { maskPhone, PhoneSheet } from "../components/PhoneVerify";
import { Appearance, LanguageSheet, LANGS, SoundsSheet } from "../components/DeviceSettings";
import { BadgeSheet, VerifiedBadge } from "../components/BadgeSheet";
import { QrSheet } from "../components/QrSheet";
import { LockSheet } from "../components/LockScreen";
import { TwoStepSheet } from "../components/TwoStep";
import { AccountsSheet } from "../components/AccountsSheet";
import { setPrefs, usePrefs } from "../lib/prefs";
import { getLock } from "../lib/lock";
import { cache } from "../lib/offline";
import { saveText } from "../lib/save";
import { preview } from "../lib/preview";
import { t } from "../lib/i18n";
import { openPrimePay } from "../lib/primepay";

const ACCENTS = ["#e0354b", "#d4a24c", "#2b8cff", "#00c9a7", "#b46bff", "#ff6a3d"];

// The email verification panel is built separately (apps/aurora-chat-web) as phone-verify.js. Its phone step is
// replaced by Nuron's own WhatsApp check (PhoneVerify), so that step is taken out each time the panel draws.
const VERIFY_PANEL = "/chat/assets/phone-verify.js";
const dropPhoneStep = (host: HTMLElement) =>
  host.querySelectorAll(".acpv .step").forEach((s) => /Step 2/.test(s.querySelector("b")?.textContent ?? "") && s.remove());
const mountVerify = (el: HTMLDivElement | null) => {
  if (!el || el.dataset.watched) return;
  el.dataset.watched = "1";
  new MutationObserver(() => dropPhoneStep(el)).observe(el, { childList: true, subtree: true });
  import(/* @vite-ignore */ VERIFY_PANEL).then((m: { mount(el: HTMLElement): void }) => m.mount(el)).catch(() => undefined);
};

type Open = "accounts" | "badge" | "qr" | "profile" | "phone" | "email" | "twostep" | "privacy" | "lock" | "starred" | "sounds" | "language" | null;

export function SettingsTab() {
  const { me, setMe, signOut, toast, openChat, convs } = useApp();
  // Coming back from paying for the badge lands on it.
  const [open, setOpen] = useState<Open>(() => (sessionStorage.getItem("nuron-badge") ? "badge" : null));
  useEffect(() => sessionStorage.removeItem("nuron-badge"), []);
  const [q, setQ] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    void backend.phoneStatus().then(setPhone).catch(() => undefined);
  }, []);
  const p = usePrefs();
  const [about, setAbout] = useState(me.about ?? "");
  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [push, setPush] = useState<PushState>("off");
  useEffect(() => {
    void pushState().then(setPush);
  }, []);
  const close = () => setOpen(null);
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

  const backUp = async () => {
    if (backingUp || !window.confirm(t("The backup file is not encrypted. Anyone who has it can read your chats. Continue?"))) return;
    setBackingUp(true);
    try {
      const chats = await backend.backup(convs);
      const text = chats
        .map((c) => `== ${c.chat} ==\n` + c.messages.map((m) => `[${new Date(m.created_at).toLocaleString()}] ${m.sender_id === me.id ? me.display_name : c.chat}: ${m.kind === "text" ? (m.body ?? preview(m)) : preview(m)}`).join("\n"))
        .join("\n\n");
      saveText(`Nuron backup ${new Date().toISOString().slice(0, 10)}.txt`, text);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBackingUp(false);
    }
  };

  const icon = (I: typeof Bell, tone = "text-gold-glow") => <I size={19} className={tone} />;
  const nav = (label: string, I: typeof Bell, go: () => void, value?: string) => ({ label, el: <Nav key={label} icon={icon(I)} label={label} value={value} onClick={go} /> });
  const toggle = (label: string, I: typeof Bell, on: boolean, change: (v: boolean) => void) => ({ label, el: <Toggle key={label} icon={icon(I)} label={label} on={on} onChange={change} /> });
  const link = (label: string, I: typeof Bell, href: string) => nav(label, I, () => window.open(href, "_blank", "noopener"));

  const sections: { title: string; rows: { label: string; el: ReactNode }[] }[] = [
    {
      title: t("Account"),
      rows: [
        nav(t("Nuron Verified"), BadgeCheck, () => setOpen("badge")),
        nav(t("Edit profile"), UserRound, () => setOpen("profile")),
        nav(t("My QR code"), QrCode, () => setOpen("qr")),
        nav(t("Phone number"), Smartphone, () => setOpen("phone"), phone ? maskPhone(phone) : t("Not verified")),
        nav(t("Email verification"), Send, () => setOpen("email")),
        nav(t("Accounts Center"), Link2, () => setOpen("accounts"), t("Primegram X, XORA, PIXEL")),
        nav(t("Prime Pay wallet"), Wallet, () => void openPrimePay("/"), t("Send money, tips and M-Pesa")),
      ],
    },
    {
      title: t("Privacy and security"),
      rows: [
        ...(backend.v3 ? [nav(t("Privacy"), UserCog, () => setOpen("privacy"))] : [toggle(t("Hide last seen"), UserCog, !!me.hide_last_seen, (v) => void save({ hide_last_seen: v }))]),
        nav(t("App lock"), Lock, () => setOpen("lock"), getLock() ? t("On") : t("Off")),
        nav(t("Two-step verification"), ShieldCheck, () => setOpen("twostep")),
      ],
    },
    {
      title: t("Chats"),
      rows: [
        ...(backend.v3 ? [nav(t("Starred messages"), Star, () => setOpen("starred"))] : []),
        toggle(t("Enter key sends"), KeyRound, p.enterToSend, (v) => setPrefs({ enterToSend: v })),
        toggle(t("Aurora reply suggestions"), Sparkles, p.smartReplies, (v) => setPrefs({ smartReplies: v })),
        nav(t("Back up chats"), DatabaseBackup, () => void backUp(), backingUp ? t("Working…") : undefined),
      ],
    },
    {
      title: t("Notifications"),
      rows: [
        push === "unsupported" || push === "blocked"
          ? { label: t("Notifications"), el: <Info key="push" icon={icon(Bell)} label={t("Notifications")} value={push === "blocked" ? t("Blocked in browser") : t("Not supported here")} /> }
          : toggle(t("Notifications"), Bell, push === "on", (v) => void togglePush(v)),
        nav(t("Sounds"), Music2, () => setOpen("sounds")),
      ],
    },
    {
      title: t("Appearance and language"),
      rows: [
        { label: `${t("Theme")} ${t("Text size")}`, el: <Appearance key="look" /> },
        {
          label: t("Accent colour"),
          el: (
            <div key="accent" className="flex items-center gap-3 px-4 py-3">
              {icon(Palette)}
              <span className="flex-1">{t("Accent colour")}</span>
              <div className="flex gap-1.5">
                {ACCENTS.map((c) => (
                  <button key={c} onClick={() => void save({ accent_color: c })} aria-label={`Accent ${c}`} className="grid h-7 w-7 place-items-center rounded-full" style={{ background: c, boxShadow: me.accent_color === c ? `0 0 12px ${c}` : "none" }}>
                    {me.accent_color === c && <Check size={14} />}
                  </button>
                ))}
              </div>
            </div>
          ),
        },
        nav(t("App language"), Globe, () => setOpen("language"), LANGS.find((l) => l.v === p.lang)?.native),
      ],
    },
    {
      title: t("Data and calls"),
      rows: [
        toggle(t("Use less data on video calls"), Gauge, p.lowDataCalls, (v) => setPrefs({ lowDataCalls: v })),
        nav(t("Clear saved copies on this device"), Trash, () => { cache.clearCopies(); toast(t("Cleared")); }),
      ],
    },
    {
      title: t("Help and about"),
      rows: [
        link(t("Privacy policy"), HelpCircle, "https://auroraprime.co.ke/privacy.html"),
        link(t("Rules of use"), Archive, "https://auroraprime.co.ke/acceptable-use.html"),
        link(t("Get the Android app"), Download, "https://auroraprime.co.ke/store.html"),
        link(t("Delete account on Primegram"), UserX, "https://primegramx.co.ke/"),
      ],
    },
  ];
  const needle = q.trim().toLowerCase();
  const shown = sections
    .map((s) => ({ ...s, rows: !needle || s.title.toLowerCase().includes(needle) ? s.rows : s.rows.filter((r) => r.label.toLowerCase().includes(needle)) }))
    .filter((s) => s.rows.length);

  return (
    <div className="flex h-full flex-col">
      <TabHeader title={t("Settings")} />
      <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-28 pt-1 no-scrollbar">
        <label className="glass-soft flex h-11 items-center gap-2 rounded-2xl px-3.5">
          <Search size={16} className="text-white/40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search settings")} aria-label={t("Search settings")} className="h-full flex-1 bg-transparent" />
        </label>
        {!needle && (
          <motion.button whileTap={{ scale: 0.98 }} transition={SPRING} onClick={() => setOpen("profile")} className="glass flex w-full items-center gap-4 rounded-[26px] p-4 text-left">
            <Avatar name={me.display_name} color={me.accent_color} size={64} src={me.avatar_url} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 text-lg font-semibold"><span className="truncate">{me.display_name}</span> <VerifiedBadge on={me.is_verified} size={18} /></p>
              <p className="truncate text-sm text-white/55">{me.about}</p>
              {me.username && <p className="text-sm text-gold-glow">@{me.username}</p>}
            </div>
            <ChevronRight size={18} className="text-white/35" />
          </motion.button>
        )}
        {shown.map((s) => (
          <section key={s.title}>
            <h2 className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-wider text-white/40">{s.title}</h2>
            <Group>{s.rows.map((r) => r.el)}</Group>
          </section>
        ))}
        {!shown.length && <p className="py-8 text-center text-sm text-white/40">{t("Nothing found")}</p>}
        <Button variant="danger" className="w-full" onClick={() => void signOut()}>
          <span className="flex items-center justify-center gap-2">
            <LogOut size={17} />
            {t("Log out")}
          </span>
        </Button>
        <p className="pt-2 text-center text-[0.6875rem] text-white/30">{t("Nuron · by AURORA EMPIRE · Made in Kenya")} 🇰🇪</p>
      </div>
      <AccountsSheet open={open === "accounts"} onClose={close} toast={toast} />
      <BadgeSheet open={open === "badge"} onClose={close} />
      <QrSheet open={open === "qr"} onClose={close} />
      <LockSheet open={open === "lock"} onClose={close} toast={toast} />
      <TwoStepSheet open={open === "twostep"} onClose={close} toast={toast} />
      <PrivacySheet open={open === "privacy"} onClose={close} />
      <SoundsSheet open={open === "sounds"} onClose={close} />
      <LanguageSheet open={open === "language"} onClose={close} />
      <PhoneSheet open={open === "phone"} onClose={close} verified={phone} onVerified={(n) => { setPhone(n); toast(t("Phone number verified")); }} />
      <Sheet open={open === "email"} onClose={close} title={t("Email verification")}>
        {/* The panel draws itself in light text, so it keeps a dark card in the light theme too. */}
        <div ref={mountVerify} className="theme-dark rounded-[26px] [html.light_&]:bg-[#0c0d14]" />
      </Sheet>
      <StarredSheet
        open={open === "starred"}
        onClose={close}
        onPick={(m) => {
          close();
          sessionStorage.setItem("aurora-jump", m.id);
          openChat(m.conversation_id);
        }}
      />
      <Sheet open={open === "profile"} onClose={close} title={t("Edit profile")}>
        <div className="space-y-3">
          <Field label={t("About")}>
            <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={140} className="h-full w-full bg-transparent" />
          </Field>
          <p className="text-xs text-white/40">{t("Your name, @username and photo come from Primegram — edit them there.")}</p>
          <Button className="w-full" disabled={saving} onClick={async () => { if (await save({ about: about.trim() })) close(); }}>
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
