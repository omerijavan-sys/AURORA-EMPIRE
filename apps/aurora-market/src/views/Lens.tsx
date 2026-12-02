import { motion } from "framer-motion";
import { Camera, ScanSearch, SlidersHorizontal, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CopilotBar } from "../components/CopilotBar";
import { CardSkeleton, ProductCard } from "../components/ProductCard";
import { Empty } from "../components/ui";
import { useApp } from "../lib/store";
import { fn } from "../lib/supabase";
import type { Product } from "../lib/types";
import { kes, shrinkImage } from "../lib/util";

export type LensQuery = { q?: string; file?: File; n: number } | null;
type Res = { products: Product[]; reply: string; filters: { category?: string | null; max_price?: number | null; min_price?: number | null; same_day?: boolean | null; keywords?: string[] } };

export function Lens({ query }: { query: LensQuery }) {
  const { loadSellers, toast, setAmbient } = useApp();
  const [busy, setBusy] = useState(false); const [res, setRes] = useState<Res | null>(null); const [photo, setPhoto] = useState<string | null>(null); const [asked, setAsked] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const run = async (q?: string, f?: File) => {
    setBusy(true); setRes(null);
    try {
      let r: Res;
      if (f) { const img = await shrinkImage(f); setPhoto(img); setAsked("Photo search"); r = await fn("bz-ai", { mode: "snap", image: img, q }); }
      else { setPhoto(null); setAsked(q!); r = await fn("bz-ai", { mode: "search", q }); }
      setRes(r); loadSellers(r.products.map((p) => p.seller_id)); if (r.products[0]) setAmbient(r.products[0].color_hex);
    } catch (e) { toast((e as Error).message, "err"); }
    setBusy(false);
  };
  useEffect(() => { if (query) run(query.q, query.file); }, [query?.n]); // eslint-disable-line
  const f = res?.filters;
  return (
    <div className="space-y-5">
      <div className="pt-2"><h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight"><ScanSearch className="text-amber-300" /> AI Lens</h1>
        <p className="mt-1 text-white/55">Describe it, say it, or snap it. The copilot reads your words and photos; prices and stock always come straight from the vault.</p></div>
      <CopilotBar busy={busy} onAsk={(q) => run(q)} onSnap={(f) => run(undefined, f)} />
      {!res && !busy && (
        <motion.button whileTap={{ scale: 0.98 }} onClick={() => file.current?.click()} className="glass led led-static flex w-full flex-col items-center gap-3 rounded-[32px] px-6 py-12 text-center">
          <div className="grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-crimson/40 to-gold/40"><Camera size={28} /></div>
          <div className="text-lg font-semibold">Snap to Shop</div><p className="max-w-sm text-sm text-white/55">Take a photo of sneakers on the street or a screenshot from TikTok — we'll find it, or the closest match, from verified sellers.</p>
          <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) run(undefined, x); e.target.value = ""; }} />
        </motion.button>)}
      {(busy || res) && (
        <div className="glass flex items-start gap-3 rounded-[26px] p-4">
          {photo ? <img src={photo} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover" /> : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-violet-400/20"><Sparkles size={18} className="text-violet-200" /></div>}
          <div className="min-w-0">
            <div className="text-xs text-white/45">{asked}</div>
            <div className="mt-0.5 text-[15px]">{busy ? "Thinking…" : res?.reply}</div>
            {f && <div className="mt-2 flex flex-wrap gap-1.5"><SlidersHorizontal size={14} className="mt-1 text-white/40" />
              {f.category && <span className="pill">{f.category}</span>}{f.max_price && <span className="pill">≤ {kes(f.max_price)}</span>}{f.min_price && <span className="pill">≥ {kes(f.min_price)}</span>}
              {f.same_day && <span className="pill">Same-day</span>}{f.keywords?.slice(0, 4).map((k) => <span key={k} className="pill">{k}</span>)}</div>}
          </div>
        </div>)}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {busy ? Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} />) : res?.products.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}
      </div>
      {res && res.products.length === 0 && <Empty icon={<ScanSearch />} title="No match yet" text="Try fewer words or a higher budget." />}
      {res && res.products.length > 1 && <p className="text-center text-xs text-white/45">Tip: tap ⇄ on 2–3 items to open the AI comparison matrix.</p>}
    </div>
  );
}
