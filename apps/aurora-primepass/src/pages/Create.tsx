import { useState } from 'react';
import { AlertTriangle, ExternalLink, Link2, MapPin, MessageCircle, Package, Pencil, Plus, QrCode, Sparkles, Store, Trash2, UserRound, Wand2 } from 'lucide-react';
import { DELIVERY_LABEL, type DeliveryType, type Item } from '../types';
import { newItemId, SOFT_LINK_LIMIT } from '../lib/payLink';
import { money } from '../lib/format';
import { qrSvg } from '../lib/receipt';
import { sampleItems, type Studio } from '../hooks/useStudio';
import { Badge, Card, CardHeader, CopyButton, Segmented, toast } from '../components/ui';

export function Create({ studio }: { studio: Studio }) {
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="min-w-0 space-y-4 lg:col-span-3">
        <SellerCard studio={studio} />
        <Products studio={studio} />
      </div>
      <div className="min-w-0 lg:col-span-2"><Links studio={studio} /></div>
    </div>
  );
}

/* ----------------------------- seller profile ----------------------------- */
function SellerCard({ studio }: { studio: Studio }) {
  const { seller, setSeller, settings, setSettings } = studio;
  const mp = seller.mpesa ?? { kind: 'phone' as const, number: '' };
  return (
    <Card>
      <CardHeader icon={UserRound} title="Seller profile" subtitle="Shown on every checkout. Buyers pay to what you enter here." />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Name or brand</span>
          <input className="field" value={seller.name} maxLength={60} onChange={(e) => setSeller({ ...seller, name: e.target.value })} placeholder="Joe Beats" /></label>
        <label className="block"><span className="label">Primegram handle</span>
          <input className="field" value={seller.handle} maxLength={40} onChange={(e) => setSeller({ ...seller, handle: e.target.value })} placeholder="@joebeats" /></label>
        <div className="sm:col-span-2">
          <span className="label">M-Pesa to receive money</span>
          <div className="flex flex-wrap gap-2">
            <Segmented label="M-Pesa type" value={mp.kind} onChange={(kind) => setSeller({ ...seller, mpesa: { ...mp, kind } })}
              options={[{ value: 'phone', label: 'Phone' }, { value: 'till', label: 'Till' }, { value: 'paybill', label: 'Paybill' }]} />
            <input className="field !w-auto min-w-0 flex-1 tabular" inputMode="numeric" value={mp.number} maxLength={15} placeholder={mp.kind === 'phone' ? '0712 345 678' : mp.kind === 'till' ? 'Till number' : 'Paybill number'}
              onChange={(e) => setSeller({ ...seller, mpesa: { ...mp, number: e.target.value } })} aria-label="M-Pesa number" />
            {mp.kind === 'paybill' && <input className="field !w-40" value={mp.account ?? ''} maxLength={30} placeholder="Account" onChange={(e) => setSeller({ ...seller, mpesa: { ...mp, account: e.target.value } })} aria-label="Paybill account" />}
          </div>
        </div>
        <label className="block"><span className="label">Paystack handle (card payments)</span>
          <input className="field" value={seller.paystack ?? ''} maxLength={60} onChange={(e) => setSeller({ ...seller, paystack: e.target.value })} placeholder="ACCT_xxxxxxxx or business handle" /></label>
        <label className="block"><span className="label">USD → KSh rate (for M-Pesa)</span>
          <input className="field tabular" inputMode="decimal" value={settings.kesPerUsd} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) setSettings({ kesPerUsd: n }); }} /></label>
      </div>
      {studio.sellerError && <p className="mt-3 flex items-center gap-2 text-xs text-amber-300"><AlertTriangle className="size-3.5 shrink-0" />{studio.sellerError}.</p>}
    </Card>
  );
}

/* -------------------------------- products -------------------------------- */
const blank = (): Item => ({ id: newItemId(), title: '', price: 0, currency: 'KES', delivery: 'digital', digital: { url: '', note: '' } });

function Products({ studio }: { studio: Studio }) {
  const { items, setItems } = studio;
  const [editing, setEditing] = useState<Item | null>(null);
  const save = (it: Item) => {
    setItems(items.some((x) => x.id === it.id) ? items.map((x) => (x.id === it.id ? it : x)) : [...items, it]);
    setEditing(null);
  };
  return (
    <Card>
      <CardHeader icon={Package} title="Products and services" subtitle={`${items.length} item${items.length === 1 ? '' : 's'}`}
        action={<button className="btn-primary" onClick={() => setEditing(blank())}><Plus className="size-4" /> Add</button>} />
      {editing && <ItemEditor key={editing.id} initial={editing} onCancel={() => setEditing(null)} onSave={save} />}
      {!items.length && !editing && (
        <div className="glass-inset rounded-3xl px-6 py-10 text-center">
          <Sparkles className="mx-auto size-7 text-violet-300/70" />
          <p className="mt-2 text-sm font-medium text-zinc-300">Nothing to sell yet</p>
          <p className="mx-auto mt-1 max-w-xs text-xs text-zinc-500">Add a beat, a design job or a pickup drop, or load three examples to see how links look.</p>
          <button className="btn-ghost mt-4" onClick={() => setItems(sampleItems())}><Wand2 className="size-4 text-violet-300" /> Load examples</button>
        </div>
      )}
      <ul className="space-y-2.5">
        {items.map((it) => {
          const err = studio.itemError(it);
          return (
            <li key={it.id} className="glass-inset flex items-start justify-between gap-3 rounded-2xl p-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-100">{it.title || 'Untitled'}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Badge tone="gold">{money(it.price || 0, it.currency)}</Badge>
                  <Badge tone="zinc">{DELIVERY_LABEL[it.delivery]}</Badge>
                </div>
                {err && <p className="mt-2 text-[11px] text-amber-300">{err}.</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                <button className="rounded-full p-2 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label={`Edit ${it.title}`} onClick={() => setEditing(it)}><Pencil className="size-4" /></button>
                <button className="rounded-full p-2 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-300" aria-label={`Delete ${it.title}`} onClick={() => setItems(items.filter((x) => x.id !== it.id))}><Trash2 className="size-4" /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ItemEditor({ initial, onSave, onCancel }: { initial: Item; onSave: (i: Item) => void; onCancel: () => void }) {
  const [d, setD] = useState<Item>(initial);
  const set = (p: Partial<Item>) => setD((cur) => ({ ...cur, ...p }));
  const setDelivery = (delivery: DeliveryType) => set({
    delivery,
    digital: delivery === 'digital' ? d.digital ?? { url: '', note: '' } : undefined,
    milestones: delivery === 'service' ? d.milestones ?? [{ title: 'Deposit', percent: 50 }, { title: 'Delivery', percent: 50 }] : undefined,
    pickup: delivery === 'pickup' ? d.pickup ?? { location: '', window: '' } : undefined,
  });
  const total = (d.milestones ?? []).reduce((s, m) => s + (Number(m.percent) || 0), 0);
  return (
    <div className="mb-4 space-y-3 rounded-3xl border border-violet-300/25 bg-violet-400/[0.04] p-4">
      <label className="block"><span className="label">Title</span><input className="field" value={d.title} maxLength={80} autoFocus onChange={(e) => set({ title: e.target.value })} placeholder="Afrobeat Loop Kit" /></label>
      <label className="block"><span className="label">Short description (optional)</span><textarea className="field min-h-[64px] resize-y" maxLength={400} value={d.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-[8rem] flex-1"><span className="label">Price</span>
          <input className="field tabular" inputMode="decimal" value={d.price || ''} placeholder="0" onChange={(e) => set({ price: Number(e.target.value.replace(/[^\d.]/g, '')) })} /></label>
        <Segmented label="Currency" value={d.currency} onChange={(currency) => set({ currency, price: currency === 'KES' ? Math.round(d.price) : d.price })} options={[{ value: 'KES', label: 'KSh' }, { value: 'USD', label: 'USD' }]} />
      </div>
      <div>
        <span className="label">Delivery</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(DELIVERY_LABEL) as DeliveryType[]).map((k) => (
            <button key={k} onClick={() => setDelivery(k)} aria-pressed={d.delivery === k}
              className={`rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition ${d.delivery === k ? 'bg-white text-obsidian' : 'glass-inset text-zinc-400 hover:text-zinc-200'}`}>{DELIVERY_LABEL[k]}</button>
          ))}
        </div>
      </div>

      {d.delivery === 'digital' && (
        <>
          <label className="block"><span className="label">Download link (https)</span><input className="field" value={d.digital?.url ?? ''} maxLength={600} onChange={(e) => set({ digital: { ...d.digital, url: e.target.value } })} placeholder="https://drive.google.com/…" /></label>
          <label className="block"><span className="label">Unlock note or code (optional)</span><input className="field" value={d.digital?.note ?? ''} maxLength={400} onChange={(e) => set({ digital: { ...d.digital, note: e.target.value } })} placeholder="Password: aurora254" /></label>
          <p className="flex gap-2 rounded-2xl bg-amber-400/10 p-3 text-[11px] leading-relaxed text-amber-200"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />The download link is stored inside the checkout link. Anyone who has the link can read it without paying, so use a private or expiring file link. Hiding it behind payment needs a server (see README).</p>
        </>
      )}
      {d.delivery === 'service' && (
        <div>
          <span className="label">Milestones ({total}% of 100%)</span>
          <div className="space-y-2">
            {(d.milestones ?? []).map((m, i) => (
              <div key={i} className="flex gap-2">
                <input className="field min-w-0 flex-1" value={m.title} maxLength={60} placeholder={`Milestone ${i + 1}`} onChange={(e) => set({ milestones: d.milestones!.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} aria-label={`Milestone ${i + 1} title`} />
                <input className="field !w-20 tabular" inputMode="numeric" value={m.percent || ''} placeholder="%" onChange={(e) => set({ milestones: d.milestones!.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value.replace(/\D/g, '')) } : x)) })} aria-label={`Milestone ${i + 1} percent`} />
                <button className="rounded-full p-2 text-zinc-500 hover:text-rose-300 disabled:opacity-30" disabled={d.milestones!.length < 2} onClick={() => set({ milestones: d.milestones!.filter((_, j) => j !== i) })} aria-label="Remove milestone"><Trash2 className="size-4" /></button>
              </div>
            ))}
          </div>
          <button className="btn-ghost mt-2 !py-1.5 text-xs" disabled={(d.milestones ?? []).length >= 8} onClick={() => set({ milestones: [...(d.milestones ?? []), { title: '', percent: Math.max(0, 100 - total) }] })}><Plus className="size-3.5" /> Milestone</button>
        </div>
      )}
      {d.delivery === 'pickup' && (
        <>
          <label className="block"><span className="label">Pickup location</span><input className="field" value={d.pickup?.location ?? ''} maxLength={160} onChange={(e) => set({ pickup: { ...d.pickup, location: e.target.value } })} placeholder="Shop 12, Kenya Town" /></label>
          <label className="block"><span className="label">Pickup time (optional)</span><input className="field" value={d.pickup?.window ?? ''} maxLength={120} onChange={(e) => set({ pickup: { location: d.pickup?.location ?? '', window: e.target.value } })} placeholder="Sat 10am to 4pm" /></label>
        </>
      )}
      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" disabled={!d.title.trim() || !(d.price > 0)} onClick={() => onSave({ ...d, title: d.title.trim(), description: d.description?.trim() || undefined })}>Save item</button>
        <button className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/* --------------------------------- links --------------------------------- */
function Links({ studio }: { studio: Studio }) {
  const { items, links, settings } = studio;
  const [qr, setQr] = useState<string | null>(null);
  const store = links.__store__;
  const preview = (code: string) => `${location.origin}${location.pathname}?pay=${code}`;
  const foreign = (() => { try { return new URL(settings.linkBase).host !== location.host; } catch { return false; } })();

  const row = (id: string, title: string, sub: string, icon: JSX.Element) => {
    const l = links[id];
    if (!l) return null;
    return (
      <li key={id} className="glass-inset rounded-2xl p-3.5">
        <div className="flex items-center gap-2.5">{icon}<div className="min-w-0"><p className="truncate text-sm font-semibold text-zinc-100">{title}</p><p className="text-[11px] text-zinc-500">{sub}</p></div></div>
        {l.error && <p className="mt-2 text-[11px] text-amber-300">{l.error}.</p>}
        {l.url && l.code && (
          <>
            <p className="mt-2.5 truncate rounded-xl bg-black/30 px-3 py-2 font-mono text-[11px] text-zinc-400" title={l.url}>{l.url}</p>
            <div className="mt-1.5 flex items-center justify-between text-[11px]">
              {l.url.length > SOFT_LINK_LIMIT ? <span className="text-amber-300">{l.url.length} characters: some apps may cut it. Try fewer items or shorter text.</span> : <span className="text-zinc-500">{l.url.length} characters</span>}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <CopyButton text={l.url} label="Copy link" />
              <a className="btn-ghost !py-2" href={preview(l.code)} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> Preview</a>
              <a className="btn-ghost !py-2" href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${l.url}`)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /> WhatsApp</a>
              <button className="btn-ghost !py-2" onClick={() => setQr(qr === id ? null : id)} aria-expanded={qr === id}><QrCode className="size-4" /> QR</button>
            </div>
            {qr === id && l.url.length < 2500 && (
              <div className="mt-3 grid place-items-center rounded-2xl bg-white p-3" dangerouslySetInnerHTML={{ __html: qrSvg(l.url, 200) }} />
            )}
            {qr === id && l.url.length >= 2500 && <p className="mt-2 text-[11px] text-amber-300">Too long for a QR code. Use fewer items.</p>}
          </>
        )}
      </li>
    );
  };

  return (
    <Card>
      <CardHeader icon={Link2} title="Your checkout links" subtitle="Signed with your key. Edits by anyone else are caught." />
      {foreign && (
        <p className="mb-4 rounded-2xl bg-violet-400/10 p-3 text-[11px] leading-relaxed text-violet-200">
          Links point at <b>{new URL(settings.linkBase).host}</b>, so that address must serve this app. To test here, use <b>Preview</b>. Change the link address in Account.
        </p>
      )}
      {!items.length ? <p className="text-sm text-zinc-500">Add a product to get its link.</p> : (
        <ul className="space-y-3">
          {store && row('__store__', `Storefront · ${items.filter((i) => !studio.itemError(i)).length} items`, 'One link that lists everything', <Store className="size-5 shrink-0 text-amber-300" />)}
          {items.map((i) => row(i.id, i.title || 'Untitled', `${money(i.price || 0, i.currency)} · ${DELIVERY_LABEL[i.delivery]}`, i.delivery === 'pickup' ? <MapPin className="size-5 shrink-0 text-violet-300" /> : <Link2 className="size-5 shrink-0 text-violet-300" />))}
        </ul>
      )}
      <button className="mt-4 text-[11px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline" onClick={() => { studio.reissue(); toast('Links re-issued with a new date', 'info'); }}>Re-issue all links</button>
    </Card>
  );
}
