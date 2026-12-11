import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { Check, GitCompareArrows, Truck } from "lucide-react";
import { useEffect, useRef } from "react";
import { useApp } from "../lib/store";
import type { Product } from "../lib/types";
import { cls, kes } from "../lib/util";
import { EscrowPill, Stars, Verified } from "./ui";

/** 3D spatial card: tilts toward the cursor (or the phone's gyroscope), with floating price and escrow pills. */
export function ProductCard({ p, i = 0 }: { p: Product; i?: number }) {
  const { openQuick, setAmbient, compare, toggleCompare, sellers } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0), my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [9, -9]), { stiffness: 220, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-11, 11]), { stiffness: 220, damping: 18 });
  const shine = useTransform([mx, my] as any, ([x, y]: number[]) => `radial-gradient(380px circle at ${(x + 0.5) * 100}% ${(y + 0.5) * 100}%, rgba(255,255,255,.16), transparent 45%)`);
  const inCompare = compare.some((c) => c.id === p.id);
  const seller = sellers[p.seller_id];
  const off = p.compare_at_kes && p.compare_at_kes > p.price_kes ? Math.round(100 * (1 - p.price_kes / p.compare_at_kes)) : 0;

  useEffect(() => { // gentle gyroscope parallax on phones
    const g = (e: DeviceOrientationEvent) => { if (e.gamma == null || e.beta == null) return; mx.set(Math.max(-0.5, Math.min(0.5, e.gamma / 60))); my.set(Math.max(-0.5, Math.min(0.5, (e.beta - 45) / 80))); };
    if (matchMedia("(pointer: coarse)").matches) window.addEventListener("deviceorientation", g); return () => window.removeEventListener("deviceorientation", g);
  }, [mx, my]);

  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.04, type: "spring", stiffness: 260, damping: 26 }}
      style={{ perspective: 900 }} className="group">
      <motion.div ref={ref} style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        onPointerMove={(e) => { const r = ref.current!.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width - 0.5); my.set((e.clientY - r.top) / r.height - 0.5); }}
        onPointerLeave={() => { mx.set(0); my.set(0); }} onPointerEnter={() => setAmbient(p.color_hex)}
        className={cls("glass cursor-pointer overflow-hidden rounded-[28px]", seller?.kyc_status === "verified" && seller.rating_avg && seller.rating_avg >= 4.8 && "led led-static")}
        onClick={() => { setAmbient(p.color_hex); openQuick(p); }} whileTap={{ scale: 0.97 }}>
        <div className="relative aspect-[4/5] overflow-hidden" style={{ transform: "translateZ(0)" }}>
          <img src={p.images?.[0]} alt={p.title} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.06]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/10" />
          <motion.div className="pointer-events-none absolute inset-0" style={{ background: shine }} />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5" style={{ transform: "translateZ(40px)" }}>
            {seller?.is_demo ? <span className="inline-flex items-center rounded-full bg-amber-300/20 px-2 py-0.5 text-[10.5px] font-bold text-amber-200 backdrop-blur">Demo</span> : <EscrowPill />}{p.same_day && <span className="inline-flex items-center gap-1 rounded-full bg-sky-400/15 px-2 py-0.5 text-[10.5px] font-semibold text-sky-200 backdrop-blur"><Truck size={11} /> Same-day</span>}
          </div>
          <button aria-label={inCompare ? "Remove from compare" : "Add to compare"} onClick={(e) => { e.stopPropagation(); toggleCompare(p); }}
            className={cls("absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full backdrop-blur-md transition", inCompare ? "led bg-white/25 text-white" : "bg-black/30 text-white/80 hover:bg-black/45")}
            style={{ transform: "translateZ(50px)" }}>{inCompare ? <Check size={16} /> : <GitCompareArrows size={16} />}</button>
          <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2" style={{ transform: "translateZ(60px)" }}>
            <div className="glass-soft rounded-2xl px-3 py-1.5">
              <div className="text-[15px] font-bold tracking-tight">{kes(p.price_kes)}</div>
              {off > 0 && <div className="text-[10.5px] text-white/55"><s>{kes(p.compare_at_kes!)}</s> <span className="font-semibold text-rose-300">−{off}%</span></div>}
            </div>
          </div>
        </div>
        <div className="space-y-1 px-4 pb-4 pt-3">
          <div className="line-clamp-1 font-semibold">{p.title}</div>
          <div className="flex items-center gap-2 text-xs text-white/55">
            {p.rating_count ? <><Stars value={p.rating_avg} size={11} /><span>({p.rating_count})</span></> : <span>New</span>}
            {seller && <span className="truncate">· {seller.store_name}</span>}{seller?.kyc_status === "verified" && <Verified small />}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

export const CardSkeleton = () => <div className="glass overflow-hidden rounded-[28px]"><div className="skeleton aspect-[4/5]" /><div className="space-y-2 p-4"><div className="skeleton h-4 w-3/4 rounded" /><div className="skeleton h-3 w-1/2 rounded" /></div></div>;
