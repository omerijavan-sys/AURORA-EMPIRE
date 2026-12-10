// Dashboard numbers, computed the same way from D1 aggregates (Worker) or from localStorage rows (local mode).

export interface EventAgg {
  kind: "view" | "click" | "checkout";
  productId: string | null;
  affiliateId: string | null;
  day: string;
  n: number;
}

export interface OrderAgg {
  productId: string;
  affiliateId: string | null;
  day: string;
  orders: number;
  gross: number;
  fees: number;
  affiliate: number;
  net: number;
}

export interface ProductPerf {
  productId: string;
  title: string;
  emoji: string;
  clicks: number;
  sales: number;
  revenue: number;
  conversion: number; // sales / clicks, 0–1
}

export interface AffiliatePerf {
  affiliateId: string;
  clicks: number;
  sales: number;
  revenue: number;
  commission: number;
}

export interface Analytics {
  days: number;
  views: number;
  clicks: number;
  checkouts: number;
  sales: number;
  gross: number;
  platformFees: number;
  affiliateCommissions: number;
  netPayout: number;
  conversionRate: number; // sales / views
  aov: number;
  series: { day: string; views: number; sales: number; gross: number }[];
  topProducts: ProductPerf[];
  affiliates: AffiliatePerf[];
}

export function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function buildAnalytics(
  events: EventAgg[],
  orders: OrderAgg[],
  products: { id: string; title: string; emoji: string }[],
  days: number,
  now: number,
): Analytics {
  const series = new Map<string, { day: string; views: number; sales: number; gross: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = dayKey(now - i * 86_400_000);
    series.set(d, { day: d, views: 0, sales: 0, gross: 0 });
  }
  const perProduct = new Map<string, ProductPerf>();
  for (const p of products) perProduct.set(p.id, { productId: p.id, title: p.title, emoji: p.emoji, clicks: 0, sales: 0, revenue: 0, conversion: 0 });
  const perAff = new Map<string, AffiliatePerf>();
  const aff = (id: string) => {
    let a = perAff.get(id);
    if (!a) perAff.set(id, (a = { affiliateId: id, clicks: 0, sales: 0, revenue: 0, commission: 0 }));
    return a;
  };
  let views = 0, clicks = 0, checkouts = 0, sales = 0, gross = 0, fees = 0, affTotal = 0, net = 0;
  for (const e of events) {
    if (e.kind === "view") {
      views += e.n;
      const s = series.get(e.day);
      if (s) s.views += e.n;
      if (e.affiliateId) aff(e.affiliateId).clicks += e.n;
    } else if (e.kind === "click") {
      clicks += e.n;
      if (e.productId) {
        const p = perProduct.get(e.productId);
        if (p) p.clicks += e.n;
      }
    } else checkouts += e.n;
  }
  for (const o of orders) {
    sales += o.orders;
    gross += o.gross;
    fees += o.fees;
    affTotal += o.affiliate;
    net += o.net;
    const s = series.get(o.day);
    if (s) {
      s.sales += o.orders;
      s.gross += o.gross;
    }
    const p = perProduct.get(o.productId);
    if (p) {
      p.sales += o.orders;
      p.revenue += o.gross;
    }
    if (o.affiliateId) {
      const a = aff(o.affiliateId);
      a.sales += o.orders;
      a.revenue += o.gross;
      a.commission += o.affiliate;
    }
  }
  for (const p of perProduct.values()) p.conversion = p.clicks ? Math.min(1, p.sales / p.clicks) : 0;
  return {
    days,
    views,
    clicks,
    checkouts,
    sales,
    gross,
    platformFees: fees,
    affiliateCommissions: affTotal,
    netPayout: net,
    conversionRate: views ? Math.min(1, sales / views) : 0,
    aov: sales ? Math.round(gross / sales) : 0,
    series: [...series.values()],
    topProducts: [...perProduct.values()].sort((a, b) => b.revenue - a.revenue || b.clicks - a.clicks),
    affiliates: [...perAff.values()].sort((a, b) => b.revenue - a.revenue || b.clicks - a.clicks),
  };
}
