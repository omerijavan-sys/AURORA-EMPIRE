// Aurora Market AI Copilot: natural-language search, Snap-to-Shop photo search, and the comparison matrix.
// The AI only turns words/photos into filters and writes verdicts. Product facts always come from Postgres.
import { admin, aiJson, CORS, json } from "../_shared/bz.ts";

const CATS = ["sneakers", "fashion", "tech", "beauty", "home", "accessories"];
const COLS = "id,title,brand,category,price_kes,compare_at_kes,stock,images,color_hex,sizes,tags,same_day,city,rating_avg,rating_count,sold_count,seller_id";
type Filters = { keywords?: string[]; category?: string | null; max_price?: number | null; min_price?: number | null; same_day?: boolean | null; sort?: string; reply?: string };

const SEARCH_PROMPT = `You turn a Kenyan shopper's request into search filters for Aurora Market.
Categories: ${CATS.join(", ")}. Prices are in KES.
Return {"keywords":[up to 6 short lowercase words incl. colours/styles/item types],"category":one of the categories or null,"max_price":number|null,"min_price":number|null,"same_day":true|null,"sort":"relevance"|"price_asc"|"price_desc"|"rating","reply":"one short friendly sentence about what you're showing"}`;

function heuristic(q: string): Filters {
  const t = q.toLowerCase(); const f: Filters = { keywords: [], sort: "relevance" };
  const under = t.match(/(?:under|below|less than|max|<)\s*(?:kes|ksh|sh)?\s*([\d,.]+)\s*(k)?/); if (under) f.max_price = Number(under[1].replace(/[,]/g, "")) * (under[2] ? 1000 : 1);
  const over = t.match(/(?:over|above|more than|from)\s*(?:kes|ksh)?\s*([\d,.]+)\s*(k)?/); if (over) f.min_price = Number(over[1].replace(/[,]/g, "")) * (over[2] ? 1000 : 1);
  if (/same[- ]?day|today|fast delivery/.test(t)) f.same_day = true;
  const syn: Record<string, string> = { shoes: "sneakers", sneaker: "sneakers", kicks: "sneakers", clothes: "fashion", hoodie: "fashion", jeans: "fashion", phone: "tech", headphones: "tech", earbuds: "tech", perfume: "beauty", skincare: "beauty", lamp: "home", bag: "accessories", backpack: "accessories", sunglasses: "accessories" };
  for (const [w, c] of Object.entries(syn)) if (t.includes(w)) { f.category = c; break; }
  for (const c of CATS) if (t.includes(c)) f.category = c;
  f.keywords = t.replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !/^(find|show|with|under|below|the|and|for|delivery|same|day|kes|ksh|want|need|some|that|less|than|clean)$/.test(w)).slice(0, 6);
  return f;
}

async function runSearch(f: Filters) {
  const db = admin();
  const base = () => {
    let q = db.from("bz_products").select(COLS).eq("status", "active").gt("stock", 0).limit(24);
    if (f.category && CATS.includes(f.category)) q = q.eq("category", f.category);
    if (f.max_price) q = q.lte("price_kes", Math.round(f.max_price));
    if (f.min_price) q = q.gte("price_kes", Math.round(f.min_price));
    if (f.same_day) q = q.eq("same_day", true);
    if (f.sort === "price_asc") q = q.order("price_kes", { ascending: true });
    else if (f.sort === "price_desc") q = q.order("price_kes", { ascending: false });
    else q = q.order("rating_avg", { ascending: false }).order("sold_count", { ascending: false });
    return q;
  };
  const words = (f.keywords ?? []).map((w) => String(w).toLowerCase().replace(/[^a-z0-9]/g, "")).filter((w) => w.length > 1).slice(0, 6);
  if (words.length) {
    const { data } = await base().textSearch("search", words.map((w) => `${w}:*`).join(" | "), { config: "simple" });
    if (data?.length) return { products: data, relaxed: false };
  }
  const { data } = await base();
  return { products: data ?? [], relaxed: words.length > 0 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => ({}));
  const db = admin();
  const ip = (req.headers.get("x-forwarded-for") ?? "anon").split(",")[0].trim();
  const { data: ok } = await db.rpc("bz_hit", { p_key: `ai:${ip}`, p_limit: 60, p_window_s: 3600 });
  if (ok === false) return json({ error: "Easy there! Try again in a few minutes." }, 429);

  if (body.mode === "search") {
    const q = String(body.q ?? "").slice(0, 300).trim();
    if (!q) return json({ error: "Tell me what you're looking for." }, 400);
    const ai = (await aiJson(SEARCH_PROMPT, q)) as Filters | null;
    const f = ai && Array.isArray(ai.keywords) ? ai : heuristic(q);
    const { products, relaxed } = await runSearch(f);
    return json({ filters: f, products, reply: relaxed ? "No exact match yet — here are the closest picks." : (f.reply || `Here's what I found for “${q}”.`) });
  }

  if (body.mode === "snap") {
    const img = String(body.image ?? "");
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(img) || img.length > 6_000_000) return json({ error: "Send a JPG, PNG or WebP photo under 4 MB." }, 400);
    const ai = (await aiJson(SEARCH_PROMPT + `\nThe shopper sent a photo. Identify the main product and fill the filters to find similar items. "reply" should name what you see.`,
      [{ type: "text", text: String(body.q ?? "Find items like this") }, { type: "image_url", image_url: { url: img } }], true)) as Filters | null;
    if (!ai) return json({ error: "Photo search is busy. Try again or describe the item." }, 503);
    const { products, relaxed } = await runSearch(ai);
    return json({ filters: ai, products, reply: relaxed ? `${ai.reply ?? "I see it"} — closest matches below.` : ai.reply });
  }

  if (body.mode === "compare") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).slice(0, 3).map(String);
    if (ids.length < 2) return json({ error: "Pick 2 or 3 products to compare." }, 400);
    const { data: ps } = await db.from("bz_products").select(COLS).in("id", ids).eq("status", "active");
    if (!ps || ps.length < 2) return json({ error: "Those products aren't available." }, 404);
    const { data: sellers } = await db.from("bz_sellers").select("id,store_name,rating_avg,rating_count,kyc_status").in("id", ps.map((p) => p.seller_id));
    const { data: revs } = await db.from("bz_reviews").select("product_id,rating,fit").in("product_id", ps.map((p) => p.id));
    const rows = ps.map((p) => {
      const s = sellers?.find((x) => x.id === p.seller_id); const r = revs?.filter((x) => x.product_id === p.id) ?? [];
      const discount = p.compare_at_kes ? Math.round(100 * (1 - p.price_kes / p.compare_at_kes)) : 0;
      const sentiment = r.length ? Math.round(100 * r.filter((x) => x.rating >= 4).length / r.length) : null;
      const quality = (Number(p.rating_avg) || Number(s?.rating_avg) || 4) * (1 + Math.min(p.sold_count, 200) / 400) * (1 + discount / 100);
      return { id: p.id, title: p.title, price: p.price_kes, discount, rating: Number(p.rating_avg) || null, reviews: p.rating_count,
        seller: s?.store_name, seller_rating: Number(s?.rating_avg) || null, verified: s?.kyc_status === "verified",
        delivery: p.same_day ? "Same-day" : "1–3 days", stock: p.stock, sentiment, quality };
    });
    const maxQ = Math.max(...rows.map((r) => r.quality / r.price));
    rows.forEach((r) => ((r as Record<string, unknown>).value = Math.round(100 * (r.quality / r.price) / maxQ)));
    const best = [...rows].sort((a, b) => (b as any).value - (a as any).value)[0];
    const ai = await aiJson(`You are Aurora Market's shopping copilot. Given 2-3 products with facts, write {"verdict":"2 short sentences: who should buy which, citing value, delivery speed and buyer trust","winner_id":"id of best value"}. Use only the facts given.`,
      JSON.stringify(rows.map(({ quality, ...r }) => r)));
    return json({
      rows: rows.map(({ quality, ...r }) => r),
      winner_id: (ai?.winner_id && rows.some((r) => r.id === ai.winner_id)) ? ai.winner_id : best.id,
      verdict: (ai?.verdict as string) || `${best.title} gives the most for your money${best.delivery === "Same-day" ? " and arrives the same day" : ""}.`,
    });
  }
  return json({ error: "Unknown mode" }, 400);
});
