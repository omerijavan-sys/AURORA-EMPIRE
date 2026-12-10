"use client";

import { ArrowDown, ArrowUp, CalendarClock, Download, Link2, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import type { Backend } from "@/lib/client/backend";
import { formatMoney } from "@/lib/money";
import { DEFAULT_COACHING } from "@/lib/slots";
import type { CreatorStore, Discount, EditableProduct, ProductType } from "@/lib/types";
import { newId } from "@/lib/validate";
import { ProductEditor } from "./ProductEditor";
import { Field, MoneyInput, PercentInput, Section, Toggle } from "./ui";

const TYPES: { type: ProductType; label: string; hint: string; icon: typeof Download; emoji: string }[] = [
  { type: "download", label: "Digital download", hint: "PDFs, presets, code, beats", icon: Download, emoji: "📦" },
  { type: "coaching", label: "1:1 booking", hint: "Coaching or consults with a slot picker", icon: CalendarClock, emoji: "🎯" },
  { type: "community", label: "Paid community", hint: "WhatsApp, Telegram, Discord access", icon: Users, emoji: "💬" },
  { type: "link", label: "Affiliate link", hint: "Gear and partner links, click-tracked", icon: Link2, emoji: "🔗" },
];

export function blankProduct(type: ProductType): EditableProduct {
  const t = TYPES.find((x) => x.type === type)!;
  return {
    id: newId("p_"),
    type,
    title: { download: "New digital product", coaching: "1:1 Coaching Call", community: "Private Community", link: "My favourite gear" }[type],
    subtitle: "",
    description: "",
    emoji: t.emoji,
    priceMinor: type === "link" ? 0 : 100000,
    compareAtMinor: null,
    badge: "",
    cta: "",
    active: true,
    affiliateBps: 0,
    bump: null,
    coaching: type === "coaching" ? { ...DEFAULT_COACHING } : null,
    community: type === "community" ? { platform: "WhatsApp" } : null,
    link: type === "link" ? { url: "https://" } : null,
    secret: {},
  };
}

export function Builder({ backend, token, draft, setDraft }: { backend: Backend; token: string; draft: CreatorStore; setDraft: React.Dispatch<React.SetStateAction<CreatorStore | null>> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const set = (fn: (d: CreatorStore) => CreatorStore) => setDraft((d) => (d ? fn(d) : d));
  const profile = draft.profile;
  const setProfile = (patch: Partial<CreatorStore["profile"]>) => set((d) => ({ ...d, profile: { ...d.profile, ...patch } }));
  const setProduct = (id: string, p: EditableProduct) => set((d) => ({ ...d, products: d.products.map((x) => (x.id === id ? p : x)) }));
  const move = (i: number, dir: -1 | 1) =>
    set((d) => {
      const products = [...d.products];
      const j = i + dir;
      if (j < 0 || j >= products.length) return d;
      [products[i], products[j]] = [products[j], products[i]];
      return { ...d, products };
    });

  return (
    <>
      <Section title="Profile" hint="The top of your link-in-bio page.">
        <div className="grid gap-4 sm:grid-cols-[88px_1fr]">
          <Field label="Avatar">
            <input className="field text-center text-3xl" value={profile.avatarEmoji} onChange={(e) => setProfile({ avatarEmoji: e.target.value })} maxLength={8} aria-label="Avatar emoji" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name">
              <input className="field" value={profile.displayName} onChange={(e) => setProfile({ displayName: e.target.value })} maxLength={60} />
            </Field>
            <Field label="Photo URL" hint="Optional; replaces the emoji">
              <input className="field" placeholder="https://…" value={profile.avatarUrl} onChange={(e) => setProfile({ avatarUrl: e.target.value })} />
            </Field>
          </div>
        </div>
        <Field label="Bio" className="mt-4">
          <textarea className="field min-h-20 resize-y" value={profile.bio} onChange={(e) => setProfile({ bio: e.target.value })} maxLength={280} placeholder="What you make and who it's for" />
        </Field>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {(["instagram", "tiktok", "youtube", "x", "whatsapp"] as const).map((k) => (
            <Field key={k} label={k === "x" ? "X" : k[0].toUpperCase() + k.slice(1)}>
              <input className="field" placeholder={k === "whatsapp" ? "2547…" : "handle"} value={profile.socials[k] ?? ""} onChange={(e) => setProfile({ socials: { ...profile.socials, [k]: e.target.value } })} />
            </Field>
          ))}
          <Field label="Ring colour">
            <select className="field" value={profile.accent} onChange={(e) => setProfile({ accent: e.target.value as CreatorStore["profile"]["accent"] })}>
              <option value="gold">Gold</option>
              <option value="crimson">Crimson</option>
              <option value="emerald">Emerald</option>
              <option value="violet">Violet</option>
            </select>
          </Field>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Currency" hint="M-Pesa needs KES">
            <select className="field" value={draft.currency} onChange={(e) => set((d) => ({ ...d, currency: e.target.value as CreatorStore["currency"] }))}>
              <option value="KES">KES</option>
              <option value="USD">USD</option>
            </select>
          </Field>
          <Field label="Default affiliate commission" hint="What promoters earn per sale">
            <PercentInput bps={profile.affiliateBps} onChange={(affiliateBps) => setProfile({ affiliateBps })} />
          </Field>
        </div>
      </Section>

      <Section
        title="Products & links"
        hint="Tap a card to edit. Order here is the order on your page."
        action={
          <button type="button" onClick={() => setAdding((a) => !a)} className="btn-gold flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm">
            <Plus className="h-4 w-4" /> Add
          </button>
        }
      >
        {adding && (
          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            {TYPES.map(({ type, label, hint, icon: Icon }) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  const p = blankProduct(type);
                  set((d) => ({ ...d, products: [...d.products, p] }));
                  setEditing(p.id);
                  setAdding(false);
                }}
                className="flex items-start gap-3 rounded-2xl bg-white/5 p-3.5 text-left ring-1 ring-white/10 transition hover:bg-white/10 hover:ring-gold/40"
              >
                <Icon className="mt-0.5 h-5 w-5 text-gold" />
                <span>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-white/45">{hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {draft.products.length === 0 && !adding && <p className="rounded-2xl bg-white/[0.03] p-6 text-center text-sm text-white/45">No products yet. Add your first one: it takes a minute.</p>}
        <ul className="space-y-2.5">
          {draft.products.map((p, i) => (
            <li key={p.id} className="rounded-2xl bg-white/[0.03] ring-1 ring-white/[0.07]">
              <div className="flex items-center gap-3 p-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/5 text-2xl">{p.emoji}</span>
                <button type="button" onClick={() => setEditing(editing === p.id ? null : p.id)} className="min-w-0 flex-1 text-left">
                  <span className={`block truncate text-sm font-semibold ${p.active ? "" : "text-white/40 line-through"}`}>{p.title}</span>
                  <span className="block text-xs text-white/45">
                    {TYPES.find((t) => t.type === p.type)?.label} · {p.type === "link" ? "free click" : formatMoney(p.priceMinor, draft.currency)}
                    {p.bump && " · + add-on"}
                  </span>
                </button>
                <Toggle checked={p.active} onChange={(active) => setProduct(p.id, { ...p, active })} label={`Show ${p.title}`} />
                <div className="hidden flex-col sm:flex">
                  <button type="button" onClick={() => move(i, -1)} aria-label="Move up" className="p-0.5 text-white/40 hover:text-white">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} aria-label="Move down" className="p-0.5 text-white/40 hover:text-white">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button type="button" onClick={() => setEditing(editing === p.id ? null : p.id)} aria-label="Edit" className="p-1.5 text-white/50 hover:text-white">
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Delete"
                  className="p-1.5 text-white/30 hover:text-crimson"
                  onClick={() => {
                    if (confirm(`Delete "${p.title}"? Past orders keep their records; hide it instead to keep buyers' downloads working.`))
                      set((d) => ({ ...d, products: d.products.filter((x) => x.id !== p.id), discounts: d.discounts.map((x) => (x.productId === p.id ? { ...x, productId: null } : x)) }));
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {editing === p.id && (
                <div className="border-t border-white/[0.07] p-4">
                  <ProductEditor backend={backend} token={token} product={p} currency={draft.currency} onChange={(np) => setProduct(p.id, np)} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Discounts draft={draft} set={set} />
    </>
  );
}

function Discounts({ draft, set }: { draft: CreatorStore; set: (fn: (d: CreatorStore) => CreatorStore) => void }) {
  const update = (id: string, patch: Partial<Discount>) => set((d) => ({ ...d, discounts: d.discounts.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  return (
    <Section
      title="Discount codes"
      hint="Buyers type these in the checkout drawer."
      action={
        <button
          type="button"
          onClick={() => set((d) => ({ ...d, discounts: [...d.discounts, { id: newId("d_"), code: "KARIBU" + (d.discounts.length + 10), kind: "percent", value: 1000, productId: null, maxUses: null, expiresAt: null, active: true }] }))}
          className="flex items-center gap-1 rounded-full bg-white/10 px-3.5 py-1.5 text-sm ring-1 ring-white/15 hover:bg-white/15"
        >
          <Plus className="h-4 w-4" /> New code
        </button>
      }
    >
      {draft.discounts.length === 0 && <p className="text-sm text-white/40">No codes yet.</p>}
      <ul className="space-y-3">
        {draft.discounts.map((d) => (
          <li key={d.id} className="grid gap-3 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/[0.07] sm:grid-cols-[1.2fr_0.9fr_1fr_1.2fr_0.8fr_auto_auto] sm:items-end">
            <Field label="Code">
              <input className="field font-mono uppercase" value={d.code} onChange={(e) => update(d.id, { code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} maxLength={24} />
            </Field>
            <Field label="Type">
              <select className="field" value={d.kind} onChange={(e) => update(d.id, { kind: e.target.value as Discount["kind"], value: e.target.value === "percent" ? 1000 : 10000 })}>
                <option value="percent">% off</option>
                <option value="amount">{draft.currency} off</option>
              </select>
            </Field>
            <Field label="Value">
              {d.kind === "percent" ? <PercentInput bps={d.value} onChange={(value) => update(d.id, { value: Math.max(100, value) })} max={100} /> : <MoneyInput value={d.value} onChange={(v) => update(d.id, { value: v ?? 0 })} currency={draft.currency} />}
            </Field>
            <Field label="Applies to">
              <select className="field" value={d.productId ?? ""} onChange={(e) => update(d.id, { productId: e.target.value || null })}>
                <option value="">All products</option>
                {draft.products.filter((p) => p.type !== "link").map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Max uses">
              <input className="field" type="number" min={1} placeholder="∞" value={d.maxUses ?? ""} onChange={(e) => update(d.id, { maxUses: e.target.value ? Math.max(1, Math.floor(Number(e.target.value))) : null })} />
            </Field>
            <div className="pb-2.5">
              <Toggle checked={d.active} onChange={(active) => update(d.id, { active })} label={`${d.code} active`} />
            </div>
            <button type="button" aria-label="Delete code" onClick={() => set((x) => ({ ...x, discounts: x.discounts.filter((y) => y.id !== d.id) }))} className="pb-3 text-white/30 hover:text-crimson">
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
