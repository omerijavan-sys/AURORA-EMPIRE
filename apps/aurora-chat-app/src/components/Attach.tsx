// The attach menu: photo, video or file, plus a poll, your location or a contact card.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, Check, FileImage, FileText, MapPin, Plus, Search, UserRound, X } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Profile, SendInput } from "../lib/types";
import { Avatar, Button, Sheet, Spinner } from "./ui";
import { Toggle } from "../screens/SettingsTab";
import { t } from "../lib/i18n";

type Pane = "menu" | "poll" | "contact";

export function AttachSheet({ open, onClose, onMedia, onFile, onSend }: { open: boolean; onClose(): void; onMedia(): void; onFile(): void; onSend(m: SendInput): void }) {
  const { toast } = useApp();
  const [pane, setPane] = useState<Pane>("menu");
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    if (open) setPane("menu");
  }, [open]);

  const shareLocation = () => {
    if (!navigator.geolocation) return toast(t("Location isn't available on this device"));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const lat = +p.coords.latitude.toFixed(6);
        const lng = +p.coords.longitude.toFixed(6);
        onSend({
          kind: "text",
          body: `📍 https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
          meta: { location: { lat, lng, accuracy: Math.round(p.coords.accuracy) } },
        });
        onClose();
      },
      (e) => {
        setLocating(false);
        toast(e.code === e.PERMISSION_DENIED ? t("Allow location access to share where you are") : t("Couldn't find your location"));
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title={pane === "poll" ? t("Create poll") : pane === "contact" ? t("Share contact") : t("Share")}>
      {pane === "menu" && (
        <div className="grid grid-cols-4 gap-2">
          <Tile icon={<FileImage />} label={t("Photos and videos")} color="#b46bff" onClick={() => (onClose(), onMedia())} />
          <Tile icon={<FileText />} label={t("Document or audio")} color="#ff5a70" onClick={() => (onClose(), onFile())} />
          <Tile icon={<BarChart3 />} label={t("Poll")} color="#d4a24c" onClick={() => setPane("poll")} />
          <Tile icon={locating ? <Spinner size={18} /> : <MapPin />} label={t("Location")} color="#00c9a7" onClick={() => !locating && shareLocation()} />
          <Tile icon={<UserRound />} label={t("Contact")} color="#2b8cff" onClick={() => setPane("contact")} />
        </div>
      )}
      {pane === "poll" && (
        <PollForm
          onSend={(m) => {
            onSend(m);
            onClose();
          }}
        />
      )}
      {pane === "contact" && (
        <ContactPicker
          onPick={(p) => {
            onSend({
              kind: "text",
              body: `👤 ${p.display_name}${p.username ? ` (@${p.username})` : ""}`,
              meta: { contact: { id: p.id, name: p.display_name, username: p.username } },
            });
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

function Tile({ icon, label, color, onClick }: { icon: ReactNode; label: string; color: string; onClick(): void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5 rounded-2xl py-2 text-[0.75rem] text-white/75 hover:bg-white/[0.05]">
      <span className="grid h-12 w-12 place-items-center rounded-full" style={{ background: `${color}33`, color }}>
        {icon}
      </span>
      {label}
    </button>
  );
}

function PollForm({ onSend }: { onSend(m: SendInput): void }) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  const clean = opts.map((o) => o.trim()).filter(Boolean);
  const ok = q.trim() && clean.length >= 2 && new Set(clean.map((o) => o.toLowerCase())).size === clean.length;
  return (
    <div className="space-y-3">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} maxLength={255} placeholder={t("Ask a question")} className="glass-soft h-12 w-full rounded-2xl px-4" />
      <div className="space-y-2">
        {opts.map((o, i) => (
          <div key={i} className="glass-soft flex h-11 items-center rounded-2xl pl-4 pr-1">
            <input
              value={o}
              onChange={(e) => setOpts((x) => x.map((y, j) => (j === i ? e.target.value : y)))}
              maxLength={100}
              placeholder={t("Option {n}", { n: i + 1 })}
              className="h-full flex-1 bg-transparent"
            />
            {opts.length > 2 && (
              <button onClick={() => setOpts((x) => x.filter((_, j) => j !== i))} aria-label={t("Remove option")} className="grid h-9 w-9 place-items-center text-white/50">
                <X size={16} />
              </button>
            )}
          </div>
        ))}
        {opts.length < 12 && (
          <button onClick={() => setOpts((x) => [...x, ""])} className="flex items-center gap-2 px-2 py-1 text-[0.875rem] text-gold-glow">
            <Plus size={16} /> {t("Add option")}
          </button>
        )}
      </div>
      <div className="glass-soft overflow-hidden rounded-2xl">
        <Toggle icon={<Check size={18} className="text-gold-glow" />} label={t("Allow multiple answers")} on={multi} onChange={setMulti} />
      </div>
      <Button className="w-full" disabled={!ok} onClick={() => onSend({ kind: "text", body: q.trim(), meta: { poll: { options: clean, multi } } })}>
        {t("Send poll")}
      </Button>
    </div>
  );
}

function ContactPicker({ onPick }: { onPick(p: Profile): void }) {
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    void backend.knownProfiles().then(setPeople).catch(() => setPeople([]));
  }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (people ?? []).filter((p) => !s || p.display_name.toLowerCase().includes(s) || (p.username ?? "").includes(s));
  }, [people, q]);
  if (!people) return <div className="grid h-24 place-items-center"><Spinner /></div>;
  return (
    <div>
      <div className="glass-soft mb-2 flex h-11 items-center gap-2 rounded-2xl px-3">
        <Search size={16} className="text-white/45" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search")} className="h-full flex-1 bg-transparent" />
      </div>
      <div className="max-h-[50dvh] overflow-y-auto no-scrollbar">
        {list.map((p) => (
          <button key={p.id} onClick={() => onPick(p)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-white/[0.05]">
            <Avatar name={p.display_name} color={p.accent_color} size={40} src={p.avatar_url} />
            <span className="min-w-0">
              <span className="block truncate">{p.display_name}</span>
              {p.username && <span className="block truncate text-xs text-white/45">@{p.username}</span>}
            </span>
          </button>
        ))}
        {list.length === 0 && <p className="py-6 text-center text-sm text-white/45">{t("No one found.")}</p>}
      </div>
    </div>
  );
}
