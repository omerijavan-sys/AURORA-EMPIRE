import { BadgeCheck, Clock, IdCard, KeyRound, Loader2, Pencil, Plus, Radio, Store, Trash2, Truck, Upload, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Sheet, Verified } from "../components/ui";
import { useApp } from "../lib/store";
import { nice, sb } from "../lib/supabase";
import type { Drop, Order, Product, Seller } from "../lib/types";
import { cls, forUpload, kes, STATUS } from "../lib/util";
import { COLS } from "./Explore";
import { OrderPass } from "./Vault";

export function Studio() {
  const { session, toast } = useApp(); const uid = session!.user.id;
  const [seller, setSeller] = useState<Seller | null | undefined>(undefined);
  const load = () => sb.from("bz_sellers").select("*").eq("user_id", uid).maybeSingle().then(({ data }) => setSeller((data as Seller) ?? null));
  useEffect(() => { load(); }, []); // eslint-disable-line
  if (seller === undefined) return <div className="skeleton h-40 rounded-[26px]" />;
  if (!seller) return <BecomeSeller done={load} />;
  if (seller.kyc_status !== "verified") return <Kyc seller={seller} done={load} />;
  return <Dashboard seller={seller} toast={toast} uid={uid} />;
}

function BecomeSeller({ done }: { done: () => void }) {
  const [name, setName] = useState(""); const [city, setCity] = useState(""); const [busy, setBusy] = useState(false); const { toast } = useApp();
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); const { error } = await sb.rpc("bz_become_seller", { p_store: name.trim().slice(0, 40), p_city: city.trim().slice(0, 40) }); setBusy(false); if (error) toast(nice(error), "err"); else done(); };
  return (
    <form onSubmit={go} className="glass mx-auto max-w-lg space-y-4 rounded-[30px] p-6">
      <Store className="text-amber-300" size={28} /><div><div className="text-xl font-bold">Open your store</div><p className="mt-1 text-sm text-white/55">Sell to buyers who pay up front into escrow. You see the guaranteed payment immediately and get paid the moment the buyer hands you their delivery code.</p></div>
      <input className="input" placeholder="Store name" value={name} onChange={(e) => setName(e.target.value)} required minLength={3} maxLength={40} />
      <input className="input" placeholder="Town" value={city} onChange={(e) => setCity(e.target.value)} required maxLength={40} />
      <button className="btn-led w-full" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Continue to verification</button>
    </form>
  );
}

function Kyc({ seller, done }: { seller: Seller; done: () => void }) {
  const { session, toast } = useApp(); const [kind, setKind] = useState("national_id"); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!file) return; setBusy(true);
    try { const f = await forUpload(file, 2200); const p = `${session!.user.id}/${crypto.randomUUID()}.${f.ext}`;
      const up = await sb.storage.from("bz-kyc").upload(p, f.blob, { contentType: f.type }); if (up.error) throw up.error;
      const { error } = await sb.rpc("bz_submit_kyc", { p_kind: kind, p_doc_path: p }); if (error) throw error; toast("Submitted — we'll verify you shortly"); done();
    } catch (e) { toast(nice(e), "err"); } setBusy(false);
  };
  return (
    <div className="glass mx-auto max-w-lg space-y-4 rounded-[30px] p-6">
      <div className="flex items-center gap-2 text-xl font-bold"><IdCard className="text-amber-300" /> Verify {seller.store_name}</div>
      {seller.kyc_status === "pending" ? <div className="flex items-start gap-3 rounded-2xl bg-amber-300/10 p-4 text-sm text-amber-100"><Clock size={18} className="mt-0.5 shrink-0" /> Your documents are being reviewed. You can list products as soon as you're verified.</div> : <>
        {seller.kyc_status === "rejected" && <p className="rounded-2xl bg-rose-500/15 p-3 text-sm text-rose-200">Not approved: {seller.kyc_note || "please upload a clearer document."}</p>}
        <p className="text-sm text-white/55">Only verified sellers can list. This protects buyers from scams. Your document is private — only HypeCraft admins can see it.</p>
        <div className="grid grid-cols-2 gap-2">{[["national_id", "National ID"], ["business", "Business permit / KRA"]].map(([id, l]) => (
          <button key={id} onClick={() => setKind(id)} className={cls("rounded-2xl py-3 text-sm font-medium", kind === id ? "led bg-white/12" : "bg-white/5 text-white/65")}>{l}</button>))}</div>
        <label className="glass-soft flex cursor-pointer items-center justify-center gap-2 rounded-2xl py-5 text-sm"><Upload size={16} /> {file ? file.name : "Upload a clear photo or PDF"}
          <input type="file" hidden accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <button className="btn-led w-full" disabled={!file || busy} onClick={submit}>{busy && <Loader2 size={16} className="animate-spin" />} Submit for verification</button></>}
    </div>
  );
}

function Dashboard({ seller, uid, toast }: { seller: Seller; uid: string; toast: (t: string, tone?: "ok" | "err") => void }) {
  const [wallet, setWallet] = useState<{ held_kes: number; available_kes: number } | null>(null); const [orders, setOrders] = useState<Order[]>([]); const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState<Order | null>(null); const [adding, setAdding] = useState(false); const [dropFor, setDropFor] = useState<Product | null>(null); const [payout, setPayout] = useState(false);
  const [codes, setCodes] = useState<Record<string, string>>({}); const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | null>(null); const [drops, setDrops] = useState<Drop[]>([]);
  const load = () => {
    sb.from("bz_wallets").select("held_kes,available_kes").eq("seller_id", seller.id).maybeSingle().then(({ data }) => setWallet(data as any));
    sb.from("bz_orders").select("*, items:bz_order_items(*)").eq("seller_id", seller.id).in("status", ["ESCROW_VAULT_HELD", "SHIPPED", "DISPUTED", "DELIVERED_RELEASED", "REFUNDED"]).order("created_at", { ascending: false }).limit(50).then(({ data }) => setOrders((data as Order[]) ?? []));
    sb.from("bz_products").select(COLS).eq("seller_id", seller.id).order("created_at", { ascending: false }).then(({ data }) => setProducts((data as Product[]) ?? []));
    sb.from("bz_drops").select("*").eq("seller_id", seller.id).gte("ends_at", new Date().toISOString()).order("ends_at").then(({ data }) => setDrops((data as Drop[]) ?? []));
  };
  const endDrop = async (d: Drop) => {
    if (!confirm("End this drop now? Buyers can no longer get the drop price. Orders already paid are not affected.")) return;
    const { error } = await sb.from("bz_drops").delete().eq("id", d.id); error ? toast(nice(error), "err") : (toast("Drop ended"), load());
  };
  useEffect(load, []); // eslint-disable-line
  const ship = async (o: Order) => { setBusy(o.id); const { error } = await sb.rpc("bz_mark_shipped", { p_order: o.id }); setBusy(null); error ? toast(nice(error), "err") : (toast("Marked as shipped"), load()); };
  const release = async (o: Order) => {
    setBusy(o.id); const { data, error } = await sb.rpc("bz_release_escrow", { p_order: o.id, p_otp: (codes[o.id] ?? "").trim() }); setBusy(null);
    if (error) return toast(nice(error), "err");
    if (data === "released") { toast(`Released ✦ ${kes(o.total_kes)} moved to your available balance`); load(); }
    else if (data === "OTP_LOCKED") toast("Too many wrong codes — locked for 1 hour", "err");
    else toast(`Wrong code. ${String(data).split(":")[1] ?? ""} tries left`, "err");
  };
  const active = orders.filter((o) => ["ESCROW_VAULT_HELD", "SHIPPED"].includes(o.status));
  return (
    <div className="space-y-5">
      <div className="glass flex flex-wrap items-center justify-between gap-4 rounded-[30px] p-5">
        <div><div className="flex items-center gap-2 text-xl font-bold">{seller.store_name} <Verified /></div><div className="text-sm text-white/50">{seller.city} · {seller.rating_count ? `${Number(seller.rating_avg).toFixed(1)}★ from ${seller.rating_count} reviews` : "New store"}</div></div>
        <div className="flex gap-3">
          <div className="glass-soft rounded-2xl px-4 py-2.5"><div className="label flex items-center gap-1"><Clock size={11} /> In vault</div><div className="text-lg font-bold text-amber-200">{kes(wallet?.held_kes ?? 0)}</div></div>
          <button onClick={() => setPayout(true)} className="glass-soft led led-static rounded-2xl px-4 py-2.5 text-left"><div className="label flex items-center gap-1"><Wallet size={11} /> Available</div><div className="text-lg font-bold text-emerald-300">{kes(wallet?.available_kes ?? 0)}</div></button>
        </div>
      </div>

      <section><h2 className="mb-2 text-lg font-semibold">To fulfil ({active.length})</h2>
        {active.length === 0 ? <p className="text-sm text-white/45">No paid orders waiting. Paid orders show up here instantly — the buyer's money is already locked in the vault.</p> :
          <div className="space-y-3">{active.map((o) => (
            <div key={o.id} className="glass rounded-[26px] p-4">
              <button className="flex w-full gap-3 text-left" onClick={() => setOpen(o)}>
                <img src={o.items?.[0]?.image ?? ""} alt="" className="h-16 w-16 rounded-2xl object-cover" />
                <div className="min-w-0 flex-1"><div className={cls("text-xs font-semibold", STATUS[o.status].tone)}>{STATUS[o.status].label}{o.is_test && " · test"}</div>
                  <div className="line-clamp-1 font-semibold">{o.items?.map((i) => `${i.title}${i.size ? ` (${i.size})` : ""} ×${i.qty}`).join(", ")}</div>
                  <div className="text-sm text-white/55">{kes(o.total_kes)} guaranteed · {o.delivery?.city}</div></div>
              </button>
              <div className="mt-3 flex flex-wrap gap-2">
                {o.status === "ESCROW_VAULT_HELD" && <button className="btn-glass !py-2.5 text-sm" disabled={busy === o.id} onClick={() => ship(o)}><Truck size={15} /> Mark shipped</button>}
                <div className="flex flex-1 gap-2"><input className="input !py-2.5 font-mono tracking-[.3em]" inputMode="numeric" maxLength={6} placeholder="Buyer's code"
                  value={codes[o.id] ?? ""} onChange={(e) => setCodes((c) => ({ ...c, [o.id]: e.target.value.replace(/\D/g, "") }))} />
                  <button className="btn-led shrink-0 !py-2.5 text-sm" disabled={(codes[o.id] ?? "").length !== 6 || busy === o.id} onClick={() => release(o)}><KeyRound size={15} /> Release</button></div>
              </div>
            </div>))}</div>}
      </section>

      <section><div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-semibold">Products ({products.length})</h2><button className="btn-led !py-2 text-sm" onClick={() => setAdding(true)}><Plus size={15} /> New product</button></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{products.map((p) => (
          <div key={p.id} className={cls("glass overflow-hidden rounded-[22px]", p.status !== "active" && "opacity-60")}><img src={p.images[0]} alt="" className="aspect-square w-full object-cover" />
            <div className="p-3"><div className="line-clamp-1 text-sm font-semibold">{p.title}</div><div className="text-xs text-white/50">{kes(p.price_kes)} · {p.stock} in stock · {p.sold_count} sold</div>
              {p.status !== "active" && <div className="text-xs font-semibold text-amber-300">{p.status === "blocked" ? "Blocked by HypeCraft" : "Paused · hidden from buyers"}</div>}
              <div className="mt-2 flex items-center justify-between gap-2">
                <button className="inline-flex items-center gap-1 text-xs text-rose-300 hover:text-rose-200 disabled:opacity-40" disabled={p.status !== "active"} onClick={() => setDropFor(p)}><Radio size={12} /> Drop</button>
                <button className="inline-flex items-center gap-1 text-xs text-white/70 hover:text-white" onClick={() => setEditing(p)}><Pencil size={12} /> Edit</button></div></div></div>))}</div>
      </section>

      {drops.length > 0 && <section><h2 className="mb-2 text-lg font-semibold">Your live drops ({drops.length})</h2><div className="space-y-2">{drops.map((d) => (
        <div key={d.id} className="glass-soft flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm">
          <div className="min-w-0"><div className="line-clamp-1 font-medium">{d.headline}</div><div className="text-xs text-white/50">{kes(d.drop_price_kes)} · {d.drop_stock} left · ends {new Date(d.ends_at).toLocaleString("en-KE", { weekday: "short", hour: "2-digit", minute: "2-digit" })}</div></div>
          <button className="shrink-0 text-xs text-rose-300 hover:text-rose-200" onClick={() => endDrop(d)}>End drop</button></div>))}</div></section>}

      {orders.some((o) => !active.includes(o)) && <section><h2 className="mb-2 text-lg font-semibold">History</h2><div className="space-y-2">{orders.filter((o) => !active.includes(o)).map((o) => (
        <button key={o.id} onClick={() => setOpen(o)} className="glass-soft flex w-full justify-between rounded-2xl px-4 py-3 text-left text-sm"><span className="line-clamp-1">{o.items?.[0]?.title}</span><span className={STATUS[o.status].tone}>{STATUS[o.status].label} · {kes(o.total_kes)}</span></button>))}</div></section>}

      <OrderPass order={open} asSeller onClose={() => { setOpen(null); load(); }} />
      <NewProduct open={adding} sellerId={seller.id} uid={uid} onClose={() => { setAdding(false); load(); }} />
      <NewDrop product={dropFor} sellerId={seller.id} onClose={() => { setDropFor(null); load(); }} />
      <EditProduct product={editing} onClose={() => { setEditing(null); load(); }} />
      <Payout open={payout} available={wallet?.available_kes ?? 0} onClose={() => { setPayout(false); load(); }} />
    </div>
  );
}

function NewProduct({ open, onClose, sellerId, uid }: { open: boolean; onClose: () => void; sellerId: string; uid: string }) {
  const { toast } = useApp(); const [busy, setBusy] = useState(false); const [files, setFiles] = useState<File[]>([]);
  const [f, setF] = useState({ title: "", category: "sneakers", brand: "", price: "", compare: "", stock: "10", sizes: "", description: "", same_day: false, color: "#e11d48" });
  const set = (k: keyof typeof f) => (e: any) => { const v = e.target.type === "checkbox" ? e.target.checked : e.target.value; setF((x) => ({ ...x, [k]: v })); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!files.length) return toast("Add at least one photo", "err"); setBusy(true);
    try {
      const images: string[] = [];
      for (const file of files.slice(0, 5)) { const f = await forUpload(file); const p = `${uid}/products/${crypto.randomUUID()}.${f.ext}`;
        const up = await sb.storage.from("bz-media").upload(p, f.blob, { contentType: f.type }); if (up.error) throw up.error; images.push(sb.storage.from("bz-media").getPublicUrl(p).data.publicUrl); }
      const sizes = f.sizes.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 15);
      const { error } = await sb.from("bz_products").insert({ seller_id: sellerId, title: f.title.slice(0, 80), category: f.category, brand: f.brand || null, price_kes: Math.round(+f.price), compare_at_kes: f.compare ? Math.round(+f.compare) : null,
        stock: Math.round(+f.stock), sizes, size_kind: sizes.length ? (f.category === "sneakers" ? "shoe" : "top") : null, description: f.description.slice(0, 2000), same_day: f.same_day, color_hex: f.color, images, tags: [] });
      if (error) throw error; toast("Listed ✦"); onClose();
    } catch (e) { toast(nice(e), "err"); } setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="New product">
      <form onSubmit={save} className="space-y-3">
        <label className="glass-soft flex cursor-pointer items-center justify-center gap-2 rounded-2xl py-5 text-sm"><Upload size={16} /> {files.length ? `${files.length} photo(s)` : "Photos (up to 5)"}
          <input type="file" hidden multiple accept="image/*" onChange={(e) => setFiles([...(e.target.files ?? [])].filter((x) => x.size < 15e6))} /></label>
        <input className="input" placeholder="Title" value={f.title} onChange={set("title")} required maxLength={80} />
        <div className="grid grid-cols-2 gap-2"><select className="input" value={f.category} onChange={set("category")}>{["sneakers", "fashion", "tech", "beauty", "home", "accessories"].map((c) => <option key={c}>{c}</option>)}</select>
          <input className="input" placeholder="Brand" value={f.brand} onChange={set("brand")} maxLength={40} /></div>
        <div className="grid grid-cols-3 gap-2"><input className="input" type="number" min={50} placeholder="Price KES" value={f.price} onChange={set("price")} required />
          <input className="input" type="number" placeholder="Was (opt.)" value={f.compare} onChange={set("compare")} /><input className="input" type="number" min={0} max={9999} placeholder="Stock" value={f.stock} onChange={set("stock")} required /></div>
        <input className="input" placeholder="Sizes, comma separated (e.g. 40, 41, 42) — leave empty if none" value={f.sizes} onChange={set("sizes")} />
        <textarea className="input min-h-[80px]" placeholder="Description" value={f.description} onChange={set("description")} maxLength={2000} />
        <div className="flex items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.same_day} onChange={set("same_day")} className="h-4 w-4 accent-rose-500" /> Same-day delivery</label>
          <label className="flex items-center gap-2 text-sm text-white/60">Glow colour <input type="color" value={f.color} onChange={set("color")} className="h-8 w-10 rounded bg-transparent" /></label></div>
        <button className="btn-led w-full" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Publish</button>
      </form>
    </Sheet>
  );
}

function NewDrop({ product: p, sellerId, onClose }: { product: Product | null; sellerId: string; onClose: () => void }) {
  const { toast } = useApp(); const [price, setPrice] = useState(""); const [stock, setStock] = useState("20"); const [hours, setHours] = useState("24"); const [headline, setHeadline] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { if (p) { setPrice(String(Math.round(p.price_kes * 0.85))); setHeadline(`Flash drop: ${p.title}`.slice(0, 80)); } }, [p?.id]); // eslint-disable-line
  const go = async () => {
    if (!p) return; setBusy(true);
    const { error } = await sb.from("bz_drops").insert({ product_id: p.id, seller_id: sellerId, headline: headline.slice(0, 80), drop_price_kes: Math.round(+price), drop_stock: Math.round(+stock),
      starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + Math.min(168, Math.max(1, +hours)) * 3600e3).toISOString() });
    setBusy(false); if (error) toast(nice(error), "err"); else { toast("You're live ✦"); onClose(); }
  };
  return (
    <Sheet open={!!p} onClose={onClose} title="Go live with a drop">
      <div className="space-y-3"><input className="input" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={80} placeholder="Headline" />
        <div className="grid grid-cols-3 gap-2"><input className="input" type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Drop price" /><input className="input" type="number" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Units" />
          <input className="input" type="number" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="Hours" /></div>
        <p className="text-xs text-white/45">Drop units are reserved separately from your normal stock. Buyers pay into escrow the same way.</p>
        <button className="btn-led w-full" disabled={busy} onClick={go}><Radio size={16} /> Start drop</button></div>
    </Sheet>
  );
}

function Payout({ open, available, onClose }: { open: boolean; available: number; onClose: () => void }) {
  const { toast } = useApp(); const [amt, setAmt] = useState(""); const [phone, setPhone] = useState(""); const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); const p = phone.replace(/\D/g, "").replace(/^0/, "254");
    const { error } = await sb.rpc("bz_request_payout", { p_amount: Math.round(+amt), p_phone: p }); setBusy(false);
    if (error) toast(nice(error), "err"); else { toast("Payout requested — sent to your M-Pesa after review"); onClose(); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Withdraw to M-Pesa">
      <div className="space-y-3"><p className="text-sm text-white/55">Available: <b className="text-emerald-300">{kes(available)}</b>. Money only becomes available after buyers confirm delivery with their code.</p>
        <input className="input" type="number" min={100} max={available} placeholder="Amount (min 100)" value={amt} onChange={(e) => setAmt(e.target.value)} />
        <input className="input" inputMode="tel" placeholder="M-Pesa number" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button className="btn-led w-full" disabled={busy || +amt < 100 || +amt > available} onClick={go}><BadgeCheck size={16} /> Request payout</button></div>
    </Sheet>
  );
}

function EditProduct({ product: p, onClose }: { product: Product | null; onClose: () => void }) {
  const { toast } = useApp(); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ price: "", compare: "", stock: "", description: "", active: true });
  useEffect(() => { if (p) setF({ price: String(p.price_kes), compare: p.compare_at_kes ? String(p.compare_at_kes) : "", stock: String(p.stock), description: p.description ?? "", active: p.status === "active" }); }, [p?.id]); // eslint-disable-line
  if (!p) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const blocked = p.status === "blocked";
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); const price = Math.round(+f.price), stock = Math.round(+f.stock), compare = f.compare ? Math.round(+f.compare) : null;
    if (!(price >= 10)) return toast("Price must be at least KES 10", "err");
    if (!(stock >= 0)) return toast("Stock can't be negative", "err");
    if (compare !== null && compare <= price) return toast("“Was” price must be higher than the price", "err");
    setBusy(true);
    const { error } = await sb.from("bz_products").update({ price_kes: price, compare_at_kes: compare, stock, description: f.description.slice(0, 2000),
      ...(blocked ? {} : { status: f.active ? "active" : "draft" }) }).eq("id", p.id);
    setBusy(false); if (error) toast(nice(error), "err"); else { toast("Saved ✦"); onClose(); }
  };
  const remove = async () => {
    if (!confirm(`Delete “${p.title}”? Past orders keep their details. This can't be undone.`)) return;
    setBusy(true); const { error } = await sb.from("bz_products").delete().eq("id", p.id); setBusy(false);
    if (error) toast(nice(error), "err"); else { toast("Deleted"); onClose(); }
  };
  return (
    <Sheet open={!!p} onClose={onClose} title={`Edit ${p.title}`}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-1"><span className="label">Price KES</span><input className="input" type="number" min={10} value={f.price} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, price: v })); }} required /></label>
          <label className="space-y-1"><span className="label">Was (opt.)</span><input className="input" type="number" value={f.compare} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, compare: v })); }} /></label>
          <label className="space-y-1"><span className="label">Stock</span><input className="input" type="number" min={0} max={9999} value={f.stock} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, stock: v })); }} required /></label>
        </div>
        <textarea className="input min-h-[80px]" placeholder="Description" value={f.description} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, description: v })); }} maxLength={2000} />
        {blocked ? <p className="rounded-2xl bg-rose-500/15 p-3 text-sm text-rose-200">HypeCraft blocked this listing. Contact support to have it reviewed.</p>
          : <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => { const v = e.target.checked; setF((x) => ({ ...x, active: v })); }} className="h-4 w-4 accent-rose-500" /> Listed (uncheck to pause and hide it from buyers)</label>}
        <div className="flex gap-2"><button type="button" className="btn-glass !text-rose-200" onClick={remove} disabled={busy}><Trash2 size={15} /> Delete</button>
          <button className="btn-led flex-1" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />} Save</button></div>
      </form>
    </Sheet>
  );
}
