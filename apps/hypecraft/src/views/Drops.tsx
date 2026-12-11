import { motion } from "framer-motion";
import { Eye, Lock, Radio, Timer, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Empty, Verified } from "../components/ui";
import { useApp } from "../lib/store";
import { sb } from "../lib/supabase";
import type { Drop } from "../lib/types";
import { cls, countdown, kes } from "../lib/util";
import { COLS } from "./Explore";

/** TikTok-style vertical glass feed of live drops with one-tap Instant Escrow Buy. */
export function Drops() {
  const { addToBag, setTab, toast, setAmbient, sellers, loadSellers } = useApp();
  const [drops, setDrops] = useState<Drop[] | null>(null); const [, tick] = useState(0); const [pick, setPick] = useState<Record<string, string>>({});
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const now = new Date().toISOString();
    sb.from("bz_drops").select(`*, product:bz_products(${COLS})`).lte("starts_at", now).gte("ends_at", now).order("ends_at").limit(20).then(({ data }) => {
      const d = ((data as Drop[]) ?? []).filter((x) => x.product); setDrops(d); loadSellers(d.map((x) => x.seller_id)); if (d[0]) setAmbient(d[0].product!.color_hex);
    });
  }, []); // eslint-disable-line
  const buy = (d: Drop) => {
    const p = d.product!; const size = pick[d.id] ?? null;
    if (sellers[d.seller_id]?.is_demo) { toast("This drop is a demo and isn't for sale", "err"); return; }
    if ((p.sizes?.length ?? 0) > 0 && !size) { toast("Pick your size first", "err"); return; }
    addToBag({ product_id: p.id, title: p.title, price: d.drop_price_kes, image: p.images[0], size, qty: 1, drop_id: d.id, color: p.color_hex, seller_id: p.seller_id });
    toast("Locked in at the drop price — pay to secure it"); setTab("bag");
  };
  if (drops === null) return <div className="skeleton mx-auto mt-4 h-[70dvh] max-w-md rounded-[36px]" />;
  if (!drops.length) return <Empty icon={<Radio />} title="No live drops right now" text="Verified sellers go live with limited drops. Check back soon." />;
  return (
    <div className="-mx-4 h-[calc(100dvh-150px)] snap-y snap-mandatory overflow-y-auto px-4 no-scrollbar" onScroll={(e) => {
      const i = Math.round(e.currentTarget.scrollTop / e.currentTarget.clientHeight); const d = drops[i]; if (d) setAmbient(d.product!.color_hex); }}>
      {drops.map((d) => {
        const p = d.product!; const s = sellers[d.seller_id]; const left = d.drop_stock; const off = Math.round(100 * (1 - d.drop_price_kes / p.price_kes));
        return (
          <section key={d.id} className="flex h-full snap-start snap-always items-center justify-center py-2">
            <div className="glass relative h-full w-full max-w-md overflow-hidden rounded-[36px]">
              {d.video_url ? <video src={d.video_url} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
                : <motion.img src={p.images[0]} alt={p.title} className="absolute inset-0 h-full w-full object-cover" initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 12, ease: "linear", repeat: Infinity, repeatType: "reverse" }} />}
              <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/90" />
              <div className="absolute inset-x-4 top-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-crimson px-2.5 py-1 text-[11px] font-bold shadow-[0_0_18px_rgba(225,29,72,.7)]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> LIVE DROP</span>
                <span className="glass-soft inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs"><Eye size={13} /> {d.viewers.toLocaleString()}</span>
              </div>
              <div className="absolute inset-x-4 bottom-4 space-y-3">
                <div className="flex items-center gap-2 text-sm text-white/80"><b>{s?.store_name}</b>{s?.kyc_status === "verified" && <Verified small />}</div>
                <h2 className="text-2xl font-bold leading-tight">{d.headline}</h2>
                <div className="glass-soft flex items-center justify-between rounded-2xl px-4 py-3">
                  <div><div className="text-2xl font-bold">{kes(d.drop_price_kes)}</div><div className="text-xs text-white/55"><s>{kes(p.price_kes)}</s> <span className="font-semibold text-rose-300">−{off}%</span></div></div>
                  <div className="text-right"><div className="flex items-center justify-end gap-1 text-xs text-white/55"><Timer size={12} /> ends in</div><div className="font-mono text-lg font-semibold text-amber-200">{countdown(d.ends_at)}</div></div>
                </div>
                <div><div className="mb-1 flex justify-between text-[11px] text-white/55"><span>{left > 0 ? `${left} left at this price` : "Sold out"}</span><span className="inline-flex items-center gap-1"><Lock size={11} /> Escrow protected</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${Math.max(6, Math.min(100, (left / Math.max(left, 30)) * 100))}%` }} /></div></div>
                {(p.sizes?.length ?? 0) > 0 && <div className="flex gap-1.5 overflow-x-auto no-scrollbar">{p.sizes!.map((z) => (
                  <button key={z} onClick={() => setPick((x) => ({ ...x, [d.id]: z }))} className={cls("shrink-0 rounded-xl px-3 py-1.5 text-sm font-semibold", pick[d.id] === z ? "led bg-white/20" : "bg-white/10 text-white/75")}>{z}</button>))}</div>}
                <motion.button whileTap={{ scale: 0.95 }} disabled={left < 1 || !!s?.is_demo} onClick={() => buy(d)} className="btn-led w-full !py-4 text-base"><Zap size={18} /> {s?.is_demo ? "Demo drop · not for sale" : "Instant Escrow Buy"}</motion.button>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
