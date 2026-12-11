import { motion } from "framer-motion";
import { Lock, Ruler, ShieldCheck, ShoppingBag, Sparkles, Truck, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../lib/store";
import { sb } from "../lib/supabase";
import type { Review } from "../lib/types";
import { cls, kes } from "../lib/util";
import { Sheet, Stars, Verified } from "./ui";

type Fit = { verdict: string; votes: number; your_size?: string | null; suggested?: string | null; confidence: string } | null;

export function QuickView() {
  const { quick: p, openQuick, addToBag, toast, setTab, sellers, loadSellers } = useApp();
  const [img, setImg] = useState(0); const [size, setSize] = useState<string | null>(null);
  const [fit, setFit] = useState<Fit>(null); const [reviews, setReviews] = useState<Review[]>([]);
  useEffect(() => {
    if (!p) return; setImg(0); setSize(null); setFit(null); setReviews([]); loadSellers([p.seller_id]);
    sb.rpc("bz_fit_advice", { p_product: p.id }).then(({ data }) => { setFit(data as Fit); if ((data as Fit)?.suggested) setSize((data as any).suggested); });
    sb.from("bz_reviews").select("*").eq("product_id", p.id).order("created_at", { ascending: false }).limit(8).then(({ data }) => setReviews((data as Review[]) ?? []));
  }, [p?.id]); // eslint-disable-line
  if (!p) return <Sheet open={false} onClose={() => {}}>{null}</Sheet>;
  const seller = sellers[p.seller_id]; const needsSize = (p.sizes?.length ?? 0) > 0; const demo = !!seller?.is_demo;
  const add = (go: boolean) => {
    if (demo) { toast("This is a demo listing and isn't for sale", "err"); return; }
    if (needsSize && !size) { toast("Pick a size first", "err"); return; }
    addToBag({ product_id: p.id, title: p.title, price: p.price_kes, image: p.images?.[0], size, qty: 1, color: p.color_hex, seller_id: p.seller_id });
    toast(go ? "Added — let's check out" : "Added to your bag"); if (go) { openQuick(null); setTab("bag"); }
  };
  return (
    <Sheet open={!!p} onClose={() => openQuick(null)} wide title={<span className="flex items-center gap-2">{seller?.store_name ?? "Product"} {seller?.kyc_status === "verified" && <Verified />}</span>}>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <motion.div key={img} initial={{ opacity: 0.4, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="overflow-hidden rounded-[26px]">
            <img src={p.images?.[img]} alt={p.title} className="aspect-square w-full object-cover" />
          </motion.div>
          {p.images.length > 1 && <div className="mt-3 flex gap-2">{p.images.map((u, i) => (
            <button key={u} onClick={() => setImg(i)} className={cls("h-16 w-16 overflow-hidden rounded-2xl ring-2 transition", i === img ? "ring-amber-300/80" : "ring-transparent opacity-60")}><img src={u} alt="" className="h-full w-full object-cover" /></button>))}</div>}
        </div>
        <div className="space-y-4">
          <div>
            <div className="text-xs uppercase tracking-[.16em] text-white/45">{p.brand || p.category}</div>
            <h2 className="mt-1 text-2xl font-bold leading-tight">{p.title}</h2>
            <div className="mt-2 flex items-center gap-2 text-sm text-white/60">{p.rating_count ? <><Stars value={p.rating_avg} /> {Number(p.rating_avg).toFixed(1)} · {p.rating_count} verified reviews</> : "No reviews yet"}{p.sold_count ? ` · ${p.sold_count} sold` : ""}</div>
          </div>
          <div className="flex items-end gap-3"><div className="text-3xl font-bold">{kes(p.price_kes)}</div>{p.compare_at_kes && p.compare_at_kes > p.price_kes && <s className="pb-1 text-white/40">{kes(p.compare_at_kes)}</s>}</div>
          {needsSize && (
            <div>
              <div className="mb-2 flex items-center justify-between"><span className="label">Size</span>
                {fit && <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-400/15 px-2.5 py-1 text-[11.5px] font-medium text-violet-200"><Sparkles size={12} /> AI fit: {fit.verdict}{fit.suggested ? ` · try ${fit.suggested}` : ""}</span>}</div>
              <div className="flex flex-wrap gap-2">{p.sizes!.map((s) => (
                <button key={s} onClick={() => setSize(s)} className={cls("min-w-[52px] rounded-2xl px-3 py-2.5 text-sm font-semibold transition", size === s ? "led bg-white/15" : "bg-white/[.06] text-white/75 hover:bg-white/10", fit?.suggested === s && size !== s && "ring-1 ring-violet-300/50")}>{s}</button>))}</div>
              {fit?.your_size && <p className="mt-2 flex items-center gap-1.5 text-xs text-white/50"><Ruler size={12} /> Based on your past orders you wear {fit.your_size}. {fit.votes ? `${fit.votes} buyers voted on fit.` : ""}</p>}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 text-center text-[11.5px] text-white/70">
            <div className="glass-soft rounded-2xl p-2.5"><Lock size={16} className="mx-auto mb-1 text-emerald-300" />Escrow vault</div>
            <div className="glass-soft rounded-2xl p-2.5"><ShieldCheck size={16} className="mx-auto mb-1 text-amber-300" />OTP delivery</div>
            <div className="glass-soft rounded-2xl p-2.5"><Truck size={16} className="mx-auto mb-1 text-sky-300" />{p.same_day ? "Same-day" : "1–3 days"}</div>
          </div>
          <div className="flex gap-2">
            <button className="btn-glass flex-1" onClick={() => add(false)} disabled={p.stock < 1 || demo}><ShoppingBag size={18} /> Add</button>
            <button className="btn-led flex-[1.4]" onClick={() => add(true)} disabled={p.stock < 1 || demo}><Zap size={18} /> {demo ? "Demo · not for sale" : p.stock < 1 ? "Sold out" : "Instant Escrow Buy"}</button>
          </div>
          {demo && <p className="rounded-2xl bg-amber-300/10 px-3 py-2 text-xs text-amber-100">This is a sample listing that shows how HypeCraft works. It can't be bought. Real items come from verified sellers.</p>}
          {p.stock > 0 && p.stock <= 5 && <p className="text-xs font-medium text-rose-300">Only {p.stock} left</p>}
          {p.description && <p className="whitespace-pre-line text-[14.5px] leading-relaxed text-white/70">{p.description}</p>}
          <div>
            <div className="label mb-2">Verified purchase reviews</div>
            {reviews.length === 0 ? <p className="text-sm text-white/45">Only buyers whose order was delivered and confirmed with the delivery code can review.</p> :
              <div className="space-y-2">{reviews.map((r) => (
                <div key={r.id} className="glass-soft rounded-2xl p-3 text-sm">
                  <div className="flex items-center justify-between"><Stars value={r.rating} /><span className="text-[10.5px] font-semibold text-emerald-300">✓ Verified purchase{r.size ? ` · size ${r.size}` : ""}{r.fit ? ` · ${r.fit === "true" ? "true to size" : "runs " + r.fit}` : ""}</span></div>
                  {r.body && <p className="mt-1.5 text-white/75">{r.body}</p>}
                  {r.media?.length ? <div className="mt-2 flex gap-2">{r.media.map((m) => /\.(mp4|webm|mov)$/i.test(m) ? <video key={m} src={m} className="h-20 w-20 rounded-xl object-cover" muted controls /> : <img key={m} src={m} alt="" className="h-20 w-20 rounded-xl object-cover" />)}</div> : null}
                </div>))}</div>}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
