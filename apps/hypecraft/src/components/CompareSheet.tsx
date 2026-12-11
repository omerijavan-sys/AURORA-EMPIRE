import { AnimatePresence, motion } from "framer-motion";
import { Crown, GitCompareArrows, Loader2, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "../lib/store";
import { fn } from "../lib/supabase";
import { cls, kes } from "../lib/util";
import { Sheet } from "./ui";

type Row = { id: string; title: string; price: number; discount: number; rating: number | null; reviews: number; seller?: string; seller_rating: number | null; verified: boolean; delivery: string; stock: number; sentiment: number | null; value: number };

/** Floating tray of picked products + the AI Smart Comparison Matrix. */
export function CompareTray() {
  const { compare, toggleCompare, clearCompare, toast } = useApp();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ rows: Row[]; winner_id: string; verdict: string } | null>(null);
  const run = async () => {
    setBusy(true); setOpen(true); setRes(null);
    try { setRes(await fn("bz-ai", { mode: "compare", ids: compare.map((c) => c.id) })); } catch (e) { toast((e as Error).message, "err"); setOpen(false); }
    setBusy(false);
  };
  const img = (id: string) => compare.find((c) => c.id === id)?.images?.[0];
  const ROWS: [string, (r: Row) => React.ReactNode][] = [
    ["Price", (r) => <b>{kes(r.price)}</b>], ["Value for money", (r) => <Meter v={r.value} />],
    ["Buyer sentiment", (r) => (r.sentiment == null ? <span className="text-white/40">No reviews yet</span> : <Meter v={r.sentiment} tone="emerald" />)],
    ["Rating", (r) => (r.rating ? `${r.rating.toFixed(1)} ★ (${r.reviews})` : "—")], ["Delivery", (r) => r.delivery],
    ["Seller", (r) => <span>{r.seller}{r.verified && <span className="ml-1 text-amber-300">✓</span>}</span>], ["Discount", (r) => (r.discount ? `−${r.discount}%` : "—")],
    ["In stock", (r) => r.stock],
  ];
  return (
    <>
      <AnimatePresence>
        {compare.length > 0 && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
            className="fixed inset-x-0 bottom-[92px] z-30 flex justify-center px-3">
            <div className="glass flex items-center gap-2 rounded-full py-1.5 pl-2 pr-1.5">
              {compare.map((c) => (
                <button key={c.id} onClick={() => toggleCompare(c)} className="group relative h-10 w-10 overflow-hidden rounded-full ring-1 ring-white/20" aria-label={`Remove ${c.title}`}>
                  <img src={c.images[0]} alt="" className="h-full w-full object-cover" /><span className="absolute inset-0 hidden place-items-center bg-black/60 group-hover:grid"><X size={14} /></span>
                </button>))}
              {compare.length < 2 && <span className="px-2 text-xs text-white/55">Pick {2 - compare.length} more</span>}
              <button disabled={compare.length < 2} onClick={run} className="btn-led !px-4 !py-2.5 text-sm"><GitCompareArrows size={16} /> Compare</button>
              <button onClick={clearCompare} className="grid h-9 w-9 place-items-center rounded-full text-white/60 hover:bg-white/10" aria-label="Clear"><X size={16} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Sheet open={open} onClose={() => setOpen(false)} wide title={<span className="flex items-center gap-2"><Sparkles size={18} className="text-violet-300" /> AI Smart Comparison</span>}>
        {busy || !res ? <div className="grid place-items-center py-16 text-white/60"><Loader2 className="animate-spin" /><p className="mt-3 text-sm">Weighing value, reviews and delivery…</p></div> : (
          <div className="space-y-4">
            <div className="glass-soft led led-static rounded-3xl p-4 text-[15px] leading-relaxed"><Sparkles size={16} className="mb-1 inline text-amber-300" /> {res.verdict}</div>
            <div className="overflow-x-auto no-scrollbar">
              <table className="w-full min-w-[520px] border-separate border-spacing-y-1 text-sm">
                <thead><tr><th />{res.rows.map((r) => (
                  <th key={r.id} className="px-2 pb-2 align-bottom">
                    <div className={cls("relative mx-auto w-28 overflow-hidden rounded-2xl", r.id === res.winner_id && "led")}>
                      <img src={img(r.id)} alt="" className="aspect-square w-full object-cover" />
                      {r.id === res.winner_id && <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-amber-300"><Crown size={11} /> Best value</span>}
                    </div><div className="mt-2 line-clamp-2 text-xs font-semibold">{r.title}</div></th>))}</tr></thead>
                <tbody>{ROWS.map(([label, f]) => (
                  <tr key={label}><td className="whitespace-nowrap py-2 pr-3 text-xs text-white/50">{label}</td>
                    {res.rows.map((r) => <td key={r.id} className={cls("rounded-xl px-2 py-2 text-center", r.id === res.winner_id ? "bg-white/[.07]" : "bg-white/[.03]")}>{f(r)}</td>)}</tr>))}</tbody>
              </table>
            </div>
          </div>)}
      </Sheet>
    </>
  );
}
const Meter = ({ v, tone = "amber" }: { v: number; tone?: "amber" | "emerald" }) => (
  <div className="mx-auto w-20"><div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className={cls("h-full rounded-full", tone === "amber" ? "bg-gradient-to-r from-crimson to-gold" : "bg-emerald-400")} style={{ width: `${v}%` }} /></div><div className="mt-1 text-[11px]">{v}%</div></div>
);
