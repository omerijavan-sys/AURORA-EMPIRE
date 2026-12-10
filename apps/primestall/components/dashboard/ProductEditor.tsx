"use client";

import { Loader2, Lock, Upload } from "lucide-react";
import { useState } from "react";
import type { Backend } from "@/lib/client/backend";
import { formatTz } from "@/lib/slots";
import type { CoachingConfig, EditableProduct, ProductSecret } from "@/lib/types";
import { Field, MoneyInput, PercentInput, Toggle } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ProductEditor({ backend, token, product: p, currency, onChange }: { backend: Backend; token: string; product: EditableProduct; currency: string; onChange: (p: EditableProduct) => void }) {
  const set = (patch: Partial<EditableProduct>) => onChange({ ...p, ...patch });
  const setSecret = (patch: Partial<ProductSecret>) => onChange({ ...p, secret: { ...p.secret, ...patch } });
  const setCoaching = (patch: Partial<CoachingConfig>) => onChange({ ...p, coaching: { ...p.coaching!, ...patch } });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[72px_1fr]">
        <Field label="Icon">
          <input className="field text-center text-2xl" value={p.emoji} onChange={(e) => set({ emoji: e.target.value })} maxLength={8} />
        </Field>
        <Field label="Title">
          <input className="field" value={p.title} onChange={(e) => set({ title: e.target.value })} maxLength={90} />
        </Field>
      </div>
      <Field label="Subtitle" hint="One line under the title">
        <input className="field" value={p.subtitle} onChange={(e) => set({ subtitle: e.target.value })} maxLength={140} />
      </Field>

      {p.type === "link" ? (
        <Field label="Link" hint="Your affiliate or partner URL. Clicks are counted in Analytics.">
          <input className="field" placeholder="https://" value={p.link?.url ?? ""} onChange={(e) => set({ link: { url: e.target.value } })} />
        </Field>
      ) : (
        <>
          <Field label="Description" hint="Shown in the checkout drawer">
            <textarea className="field min-h-20 resize-y" value={p.description} onChange={(e) => set({ description: e.target.value })} maxLength={1500} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Price" hint="0 = free (still collects emails)">
              <MoneyInput value={p.priceMinor} onChange={(v) => set({ priceMinor: v ?? 0 })} currency={currency} />
            </Field>
            <Field label="Was (optional)" hint="Shows a red -% badge">
              <MoneyInput value={p.compareAtMinor} onChange={(v) => set({ compareAtMinor: v || null })} currency={currency} allowEmpty placeholder="—" />
            </Field>
            <Field label="Affiliate commission" hint="0 = store default">
              <PercentInput bps={p.affiliateBps} onChange={(affiliateBps) => set({ affiliateBps })} />
            </Field>
          </div>
          <Field label="Urgency badge" hint='e.g. "Only 5 spots left" or "Launch price ends Sunday"'>
            <input className="field" value={p.badge} onChange={(e) => set({ badge: e.target.value })} maxLength={40} />
          </Field>
        </>
      )}

      {p.type === "download" && (
        <Delivery backend={backend} token={token} label="File buyers get" url={p.secret.fileUrl} fileKey={p.secret.fileKey} name={p.secret.fileName} onUrl={(fileUrl) => setSecret({ fileUrl })} onUpload={(fileKey, fileName) => setSecret({ fileKey, fileName })} onName={(fileName) => setSecret({ fileName })} />
      )}

      {p.type === "coaching" && p.coaching && (
        <div className="space-y-4 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/[0.07]">
          <p className="text-sm font-semibold">Availability</p>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => {
              const on = p.coaching!.days.includes(i);
              return (
                <button key={d} type="button" onClick={() => setCoaching({ days: on ? p.coaching!.days.filter((x) => x !== i) : [...p.coaching!.days, i].sort() })} className={`rounded-xl px-3 py-1.5 text-sm ring-1 ${on ? "bg-gold/20 text-gold ring-gold/50" : "bg-white/5 text-white/50 ring-white/10"}`}>
                  {d}
                </button>
              );
            })}
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Session (min)">
              <select className="field" value={p.coaching.durationMin} onChange={(e) => setCoaching({ durationMin: Number(e.target.value) })}>
                {[15, 20, 30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="From">
              <select className="field" value={p.coaching.startHour} onChange={(e) => setCoaching({ startHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Until">
              <select className="field" value={p.coaching.endHour} onChange={(e) => setCoaching({ endHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => h + 1).map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Time zone">
              <select className="field" value={p.coaching.tzOffsetMin} onChange={(e) => setCoaching({ tzOffsetMin: Number(e.target.value) })}>
                {[-300, -240, 0, 60, 120, 180, 240, 330, 480].map((o) => (
                  <option key={o} value={o}>
                    {formatTz(o)}
                    {o === 180 ? " (Nairobi)" : o === 60 ? " (Lagos)" : o === 120 ? " (Jo'burg)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Minimum notice (hours)">
              <input className="field" type="number" min={0} max={336} value={p.coaching.leadHours} onChange={(e) => setCoaching({ leadHours: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
            </Field>
            <Field label="Bookable ahead (days)">
              <input className="field" type="number" min={1} max={60} value={p.coaching.horizonDays} onChange={(e) => setCoaching({ horizonDays: Math.max(1, Math.min(60, Math.floor(Number(e.target.value) || 1))) })} />
            </Field>
          </div>
          <SecretField label="Call link" hint="Google Meet / Zoom. Shown only after payment." value={p.secret.meetingUrl} onChange={(meetingUrl) => setSecret({ meetingUrl })} />
        </div>
      )}

      {p.type === "community" && (
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Field label="Platform">
            <select className="field" value={p.community?.platform ?? "WhatsApp"} onChange={(e) => set({ community: { platform: e.target.value } })}>
              {["WhatsApp", "Telegram", "Discord", "Slack", "Skool", "Circle", "Community"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <SecretField label="Invite link" hint="Unlocked only after payment." value={p.secret.inviteUrl} onChange={(inviteUrl) => setSecret({ inviteUrl })} />
        </div>
      )}

      {p.type !== "link" && (
        <div className="rounded-2xl border border-dashed border-gold/40 bg-gold/[0.04] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Order bump</p>
              <p className="text-xs text-white/45">A one-tap add-on in checkout, e.g. &quot;Add VIP template for KES 300&quot;.</p>
            </div>
            <Toggle checked={!!p.bump} onChange={(on) => set({ bump: on ? { title: "VIP template", description: "", priceMinor: 30000 } : null })} label="Order bump" />
          </div>
          {p.bump && (
            <div className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
                <Field label="Add-on name">
                  <input className="field" value={p.bump.title} onChange={(e) => set({ bump: { ...p.bump!, title: e.target.value } })} maxLength={80} />
                </Field>
                <Field label="Add-on price">
                  <MoneyInput value={p.bump.priceMinor} onChange={(v) => set({ bump: { ...p.bump!, priceMinor: v ?? 0 } })} currency={currency} />
                </Field>
              </div>
              <Field label="One-line pitch">
                <input className="field" value={p.bump.description} onChange={(e) => set({ bump: { ...p.bump!, description: e.target.value } })} maxLength={200} />
              </Field>
              <Delivery backend={backend} token={token} label="Add-on file" url={p.secret.bumpFileUrl} fileKey={p.secret.bumpFileKey} onUrl={(bumpFileUrl) => setSecret({ bumpFileUrl })} onUpload={(bumpFileKey) => setSecret({ bumpFileKey })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SecretField({ label, hint, value, onChange }: { label: string; hint: string; value?: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald" />
        <input className="field pl-10" placeholder="https://" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
      </div>
    </Field>
  );
}

function Delivery({
  backend, token, label, url, fileKey, name, onUrl, onUpload, onName,
}: {
  backend: Backend; token: string; label: string; url?: string; fileKey?: string; name?: string;
  onUrl: (v: string) => void; onUpload: (key: string, name: string) => void; onName?: (v: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-3 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/[0.07]">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Lock className="h-4 w-4 text-emerald" /> {label}
        <span className="font-normal text-white/40">· unlocked through a signed link that expires after 24 h</span>
      </p>
      {fileKey ? (
        <p className="flex items-center justify-between rounded-xl bg-emerald/10 px-3 py-2 text-sm text-emerald ring-1 ring-emerald/30">
          <span className="truncate">Uploaded: {fileKey.split("/").pop()}</span>
          <button type="button" className="text-xs text-white/60 underline" onClick={() => onUpload("", "")}>
            Remove
          </button>
        </p>
      ) : (
        <input className="field" placeholder="Private link: Google Drive, Dropbox, S3 (https://…)" value={url ?? ""} onChange={(e) => onUrl(e.target.value)} />
      )}
      <div className="flex flex-wrap items-center gap-3">
        {backend.health.files && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm ring-1 ring-white/15 hover:bg-white/15">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload file
            <input
              type="file"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBusy(true);
                setErr(null);
                try {
                  const r = await backend.uploadFile(token, f);
                  onUpload(r.fileKey, r.fileName);
                } catch (x) {
                  setErr((x as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
        )}
        {onName && <input className="field max-w-xs flex-1 !py-2 text-sm" placeholder="File name buyers see" value={name ?? ""} onChange={(e) => onName(e.target.value)} />}
      </div>
      {err && <p className="text-sm text-red-300">{err}</p>}
    </div>
  );
}
