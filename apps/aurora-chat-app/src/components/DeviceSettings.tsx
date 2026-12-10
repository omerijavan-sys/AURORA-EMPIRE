// Settings kept on this device: theme, text size, notification sounds and language.
import type { ReactNode } from "react";
import { Check, Moon, Music2, Phone, Smartphone, Sun, Users, Vibrate } from "lucide-react";
import { setPrefs, usePrefs, type Lang, type TextSize, type Theme } from "../lib/prefs";
import { playTone, previewRingtone, RINGTONES, TONES } from "../lib/tones";
import { t } from "../lib/i18n";
import { Sheet } from "./ui";

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: ReactNode; aria?: string }[]; onChange(v: T): void; label: string;
}) {
  return (
    <div className="glass-soft grid gap-1 rounded-2xl p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.v}
          role="radio"
          aria-checked={value === o.v}
          aria-label={o.aria}
          onClick={() => value !== o.v && onChange(o.v)}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[0.8125rem] transition-colors ${value === o.v ? "bg-crimson font-semibold text-snow" : "text-white/60"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Theme and text size, shown inline in Settings. */
export function Appearance() {
  const p = usePrefs();
  const themes: { v: Theme; label: ReactNode }[] = [
    { v: "system", label: <><Smartphone size={15} />{t("Auto")}</> },
    { v: "light", label: <><Sun size={15} />{t("Light")}</> },
    { v: "dark", label: <><Moon size={15} />{t("Dark")}</> },
  ];
  const sizes: { v: TextSize; px: number; name: string }[] = [
    { v: "small", px: 13, name: t("Small") },
    { v: "medium", px: 15, name: t("Medium") },
    { v: "large", px: 17, name: t("Large") },
    { v: "xl", px: 19, name: t("Extra large") },
  ];
  return (
    <div className="space-y-4 px-4 py-4">
      <div>
        <p className="mb-2 text-[0.875rem] font-medium">{t("Theme")}</p>
        <Segmented label={t("Theme")} value={p.theme} options={themes} onChange={(theme) => setPrefs({ theme })} />
      </div>
      <div>
        <p className="mb-2 text-[0.875rem] font-medium">{t("Text size")}</p>
        <Segmented
          label={t("Text size")}
          value={p.textSize}
          options={sizes.map((s) => ({ v: s.v, aria: s.name, label: <span className="font-semibold" style={{ fontSize: s.px }}>A</span> }))}
          onChange={(textSize) => setPrefs({ textSize })}
        />
        <p className="mt-1.5 text-[0.75rem] text-white/45">{sizes.find((s) => s.v === p.textSize)?.name}</p>
      </div>
    </div>
  );
}

/** Message, group and call sounds, and vibration. */
export function SoundsSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const p = usePrefs();
  return (
    <Sheet open={open} onClose={onClose} title={t("Sounds")}>
      <div className="space-y-5">
        <ToneList
          icon={<Music2 size={16} />}
          label={t("Message tone")}
          value={p.messageTone}
          options={Object.entries(TONES).map(([id, x]) => [id, x.label])}
          onPick={(id) => {
            setPrefs({ messageTone: id });
            playTone(id);
          }}
        />
        <ToneList
          icon={<Users size={16} />}
          label={t("Group tone")}
          value={p.groupTone}
          options={Object.entries(TONES).map(([id, x]) => [id, x.label])}
          onPick={(id) => {
            setPrefs({ groupTone: id });
            playTone(id);
          }}
        />
        <ToneList
          icon={<Phone size={16} />}
          label={t("Ringtone")}
          value={p.ringtone}
          options={Object.entries(RINGTONES).map(([id, x]) => [id, x.label])}
          onPick={(id) => {
            setPrefs({ ringtone: id });
            previewRingtone(id);
          }}
        />
        <button onClick={() => setPrefs({ vibrate: !p.vibrate })} className="glass-soft flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left">
          <Vibrate size={18} className="text-gold-glow" />
          <span className="flex-1">{t("Vibrate")}</span>
          <span className={`relative h-7 w-12 rounded-full transition-colors ${p.vibrate ? "bg-crimson" : "bg-white/15"}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-snow shadow ${p.vibrate ? "right-0.5" : "left-0.5"}`} />
          </span>
        </button>
        <p className="text-[0.75rem] text-white/45">
          {t("These sounds play while Aurora Chat is open. When it's closed, your phone plays its own notification sound.")}
        </p>
      </div>
    </Sheet>
  );
}

function ToneList({ icon, label, value, options, onPick }: {
  icon: ReactNode; label: string; value: string; options: [string, string][]; onPick(id: string): void;
}) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-[0.875rem] font-medium">
        <span className="text-gold-glow">{icon}</span>
        {label}
      </p>
      <div className="glass-soft grid grid-cols-3 gap-1 rounded-2xl p-1" role="radiogroup" aria-label={label}>
        {options.map(([id, name]) => (
          <button
            key={id}
            role="radio"
            aria-checked={value === id}
            onClick={() => onPick(id)}
            className={`rounded-xl px-2 py-2 text-[0.8125rem] transition-colors ${value === id ? "bg-crimson font-semibold text-snow" : "text-white/60"}`}
          >
            {t(name)}
          </button>
        ))}
      </div>
    </div>
  );
}

export const LANGS: { v: Lang; name: string; native: string }[] = [
  { v: "en", name: "English", native: "English" },
  { v: "sw", name: "Kiswahili", native: "Kiswahili" },
];

export function LanguageSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const p = usePrefs();
  return (
    <Sheet open={open} onClose={onClose} title={t("App language")}>
      <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
        {LANGS.map((l) => (
          <button
            key={l.v}
            onClick={() => {
              setPrefs({ lang: l.v });
              onClose();
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
          >
            <span className="flex-1">{l.native}</span>
            {p.lang === l.v && <Check size={18} className="text-crimson-glow" />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
