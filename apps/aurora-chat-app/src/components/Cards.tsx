// Special messages: polls, shared locations and contact cards.
import { useState } from "react";
import { Check, MapPin, MessageCircle, UserRound } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Member, Message } from "../lib/types";
import { Avatar, Sheet } from "./ui";
import { t } from "../lib/i18n";

export const isCard = (m: Message) => !!(m.media_meta.poll || m.media_meta.location || m.media_meta.contact);

export function PollCard({ m, members, onVote }: { m: Message; members: Member[]; onVote(option: number, on: boolean): void }) {
  const { me } = useApp();
  const [who, setWho] = useState(false);
  const options = m.media_meta.poll?.options ?? [];
  const votes = m.votes ?? [];
  const voters = new Set(votes.map((v) => v.user_id)).size;
  const mine = new Set(votes.filter((v) => v.user_id === me.id).map((v) => v.option));
  const most = Math.max(1, ...options.map((_, i) => votes.filter((v) => v.option === i).length));
  const name = (id: string) => (id === me.id ? t("You") : (members.find((x) => x.user_id === id)?.profile?.display_name ?? t("Someone")));
  if (!options.length) return <p className="text-[0.875rem] italic text-white/50">📊 {t("Poll (can't be read on this device)")}</p>;
  return (
    <div className="min-w-[230px] max-w-[300px]">
      <p className="text-[0.9375rem] font-semibold leading-snug">{m.body}</p>
      <p className="mb-2 text-[0.71875rem] text-white/50">{m.media_meta.poll?.multi ? t("Select one or more") : t("Select one")}</p>
      <div className="space-y-2">
        {options.map((o, i) => {
          const n = votes.filter((v) => v.option === i).length;
          const on = mine.has(i);
          return (
            <button key={i} onClick={() => onVote(i, !on)} disabled={!!m.pending} className="block w-full text-left" aria-pressed={on}>
              <span className="flex items-center gap-2">
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on ? "border-gold-glow bg-gold-glow text-black" : "border-white/40"}`}>
                  {on && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="flex-1 text-[0.875rem]">{o}</span>
                <span className="text-[0.75rem] text-white/55">{n}</span>
              </span>
              <span className="ml-7 mt-1 block h-1.5 overflow-hidden rounded-full bg-white/10">
                <span className="block h-full rounded-full bg-gold-glow transition-all" style={{ width: `${(n / most) * 100}%` }} />
              </span>
            </button>
          );
        })}
      </div>
      <button onClick={() => setWho(true)} className="mt-2.5 w-full border-t border-white/10 pt-2 text-center text-[0.8125rem] text-gold-glow">
        {t("View votes")} · {voters}
      </button>
      <Sheet open={who} onClose={() => setWho(false)} title={t("Poll details")}>
        <p className="mb-3 font-semibold">{m.body}</p>
        <div className="space-y-3">
          {options.map((o, i) => {
            const ids = votes.filter((v) => v.option === i).map((v) => v.user_id);
            return (
              <div key={i} className="glass-soft rounded-2xl px-4 py-3">
                <p className="flex justify-between text-[0.875rem] font-medium">
                  {o} <span className="text-white/50">{ids.length}</span>
                </p>
                {ids.length > 0 && <p className="mt-1 text-[0.8125rem] text-white/60">{ids.map(name).join(", ")}</p>}
              </div>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}

/** OpenStreetMap tile coordinates at a zoom level. */
function tile(lat: number, lng: number, z: number) {
  const n = 2 ** z;
  const x = ((lng + 180) / 360) * n;
  const r = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return { x: Math.floor(x), y: Math.floor(y), fx: x % 1, fy: y % 1 };
}

export function LocationCard({ m }: { m: Message }) {
  const loc = m.media_meta.location;
  if (loc?.lat === undefined || loc.lng === undefined) return <p className="text-[0.875rem] italic text-white/50">📍 {t("Location (can't be read on this device)")}</p>;
  const tl = tile(loc.lat, loc.lng, 15);
  const maps = `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`;
  return (
    <a href={maps} target="_blank" rel="noreferrer" className="block w-[240px] overflow-hidden rounded-[16px] bg-black/30">
      <span className="relative block h-[140px] overflow-hidden">
        <img
          src={`https://tile.openstreetmap.org/15/${tl.x}/${tl.y}.png`}
          alt="Map"
          className="absolute h-[256px] w-[256px] max-w-none"
          style={{ left: 120 - tl.fx * 256, top: 70 - tl.fy * 256 }}
          draggable={false}
        />
        <MapPin size={30} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full fill-crimson text-snow drop-shadow" />
      </span>
      <span className="flex items-center justify-between px-3 py-2 text-[0.8125rem]">
        <span>📍 {t("Location")}</span>
        <span className="text-gold-glow">{t("Open in Maps")}</span>
      </span>
      <span className="block px-3 pb-2 text-[0.625rem] text-white/35">© OpenStreetMap contributors</span>
    </a>
  );
}

export function ContactCard({ m }: { m: Message }) {
  const { me, toast, openChat, refresh } = useApp();
  const c = m.media_meta.contact;
  if (!c?.id) return <p className="text-[0.875rem] italic text-white/50">👤 {t("Contact (can't be read on this device)")}</p>;
  const message = async () => {
    try {
      const id = await backend.startDirect(c.id!);
      refresh();
      openChat(id);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <div className="w-[230px]">
      <div className="flex items-center gap-3 py-1">
        <Avatar name={c.name ?? "Contact"} color="#d4a24c" size={42} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{c.name}</p>
          {c.username && <p className="truncate text-[0.75rem] text-white/50">@{c.username}</p>}
        </div>
      </div>
      {c.id !== me.id && (
        <button onClick={() => void message()} className="mt-1.5 flex w-full items-center justify-center gap-1.5 border-t border-white/10 pt-2 text-[0.8125rem] text-gold-glow">
          <MessageCircle size={14} /> {t("Message")}
        </button>
      )}
    </div>
  );
}

export { UserRound };
