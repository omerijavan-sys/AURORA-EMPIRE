import { motion } from "framer-motion";
import { Flame, Lock, Radio, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { CopilotBar } from "../components/CopilotBar";
import { CardSkeleton, ProductCard } from "../components/ProductCard";
import { useApp } from "../lib/store";
import { sb } from "../lib/supabase";
import type { Drop, Product } from "../lib/types";
import { cls, countdown, kes } from "../lib/util";

export const COLS = "id,seller_id,title,description,category,brand,price_kes,compare_at_kes,stock,images,video_url,color_hex,sizes,size_kind,tags,same_day,city,status,rating_avg,rating_count,sold_count";
const CATS = [["all", "For you"], ["sneakers", "Sneakers"], ["fashion", "Fashion"], ["tech", "Tech"], ["beauty", "Beauty"], ["home", "Home"], ["accessories", "Accessories"]] as const;

export function Explore({ ask }: { ask: (q?: string, f?: File) => void }) {
  const { loadSellers, setTab, setAmbient } = useApp();
  const [cat, setCat] = useState<string>("all"); const [items, setItems] = useState<Product[] | null>(null);
  const [drops, setDrops] = useState<Drop[]>([]); const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    setItems(null);
    let q = sb.from("bz_products").select(COLS).eq("status", "active").order("sold_count", { ascending: false }).limit(60);
    if (cat !== "all") q = q.eq("category", cat);
    q.then(({ data }) => { const d = (data as Product[]) ?? []; setItems(d); loadSellers(d.map((p) => p.seller_id)); if (d[0]) setAmbient(d[0].color_hex); });
  }, [cat]); // eslint-disable-line
  useEffect(() => {
    const now = new Date().toISOString();
    sb.from("bz_drops").select(`*, product:bz_products(${COLS})`).lte("starts_at", now).gte("ends_at", now).gt("drop_stock", 0).order("ends_at").limit(8)
      .then(({ data }) => setDrops(((data as Drop[]) ?? []).filter((d) => d.product)));
  }, []);
  return (
    <div className="space-y-7">
      <section className="pt-2">
        <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-[34px] font-bold leading-[1.05] tracking-tight sm:text-5xl">
          Shop like it's <span className="bg-gradient-to-r from-[#ff4d6d] via-[#f5c26b] to-[#fff2d6] bg-clip-text text-transparent">2030</span>.
        </motion.h1>
        <p className="mt-2 max-w-xl text-[15px] text-white/60">Every shilling waits in an escrow vault until you hold the item and hand over your delivery code. No code, no payout.</p>
        <div className="mt-5"><CopilotBar big onAsk={(q) => ask(q)} onSnap={(f) => ask(undefined, f)} /></div>
        <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar">
          {["Clean minimalist sneakers under KES 4,500 with same-day delivery", "Gift for her under 3k", "Noise-cancelling earbuds", "Hoodie for Nairobi nights"].map((s) => (
            <button key={s} className="pill shrink-0 hover:bg-white/10" onClick={() => ask(s)}><Sparkles size={11} className="mr-1 inline text-amber-300" />{s}</button>))}
        </div>
      </section>

      {drops.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-lg font-semibold"><Radio size={18} className="text-crimson" /> Live drops</h2>
            <button className="text-sm text-white/60 hover:text-white" onClick={() => setTab("drops")}>Watch all →</button></div>
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 no-scrollbar">
            {drops.map((d) => (
              <button key={d.id} onClick={() => setTab("drops")} className="glass led relative h-56 w-40 shrink-0 snap-start overflow-hidden rounded-[26px] text-left">
                <img src={d.product!.images[0]} alt="" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30" />
                <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-crimson px-2 py-0.5 text-[10px] font-bold"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> LIVE</span>
                <div className="absolute inset-x-2.5 bottom-2.5"><div className="line-clamp-2 text-[13px] font-semibold leading-tight">{d.headline}</div>
                  <div className="mt-1 text-xs text-amber-200">{kes(d.drop_price_kes)} · <span className="font-mono">{countdown(d.ends_at)}</span></div></div>
              </button>))}
          </div>
        </section>
      )}

      <section>
        <div className="sticky top-[68px] z-20 -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-2 no-scrollbar">
          {CATS.map(([id, label]) => (
            <button key={id} onClick={() => setCat(id)} className={cls("relative shrink-0 rounded-full px-4 py-2 text-sm font-medium transition", cat === id ? "text-white" : "glass-soft text-white/65 hover:text-white")}>
              {cat === id && <motion.span layoutId="cat" className="glass led absolute inset-0 rounded-full" transition={{ type: "spring", stiffness: 400, damping: 30 }} />}
              <span className="relative">{label}</span></button>))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {items === null ? Array.from({ length: 8 }, (_, i) => <CardSkeleton key={i} />) : items.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}
        </div>
        {items?.length === 0 && <p className="py-10 text-center text-white/50">Nothing here yet.</p>}
      </section>

      <section className="grid gap-3 pb-4 sm:grid-cols-3">
        {[[Lock, "Escrow vault", "Paid money is locked. Sellers see it but can't touch it until delivery."], [ShieldCheck, "6-digit delivery code", "Inspect the item first. Only then hand over your code to release payment."],
          [Flame, "Scam Shield", "Links, phone numbers and outside-payment requests are blocked in order chat."]].map(([I, t, d]: any) => (
          <div key={t} className="glass rounded-[26px] p-5"><I size={22} className="text-amber-300" /><div className="mt-3 font-semibold">{t}</div><p className="mt-1 text-sm text-white/55">{d}</p></div>))}
      </section>
    </div>
  );
}
