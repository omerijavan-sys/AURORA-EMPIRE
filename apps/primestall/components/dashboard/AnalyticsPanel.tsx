"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { Analytics } from "@/lib/analytics";
import type { Backend } from "@/lib/client/backend";
import { formatMoney } from "@/lib/money";
import { Section, Stat } from "./ui";

const pct = (x: number) => `${(x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0)}%`;

export function AnalyticsPanel({ backend, token, currency }: { backend: Backend; token: string; currency: string }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    backend.analytics(token, days).then(setData, (e) => setError((e as Error).message));
  }, [backend, token, days]);

  if (error) return <p className="text-red-300">{error}</p>;
  return (
    <>
      <div className="flex gap-1.5">
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" onClick={() => setDays(d)} className={`rounded-full px-3.5 py-1.5 text-sm ring-1 ${d === days ? "bg-white/10 font-semibold ring-white/20" : "text-white/50 ring-white/10"}`}>
            {d} days
          </button>
        ))}
      </div>
      {!data ? (
        <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-white/40" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Gross revenue" value={formatMoney(data.gross, currency)} sub={`${data.sales} sale${data.sales === 1 ? "" : "s"}`} tone="text-gold" />
            <Stat label="Net payout" value={formatMoney(data.netPayout, currency)} sub="after fees & commissions" tone="text-emerald" />
            <Stat label="Conversion rate" value={pct(data.conversionRate)} sub={`${data.views} store views`} />
            <Stat label="Avg order" value={formatMoney(data.aov, currency)} sub={`${data.checkouts} checkouts started`} />
          </div>
          <Section title={`Revenue per day, last ${days} days`} hint={`${currency}, paid orders only`}>
            <RevenueBars series={data.series} currency={currency} />
          </Section>
          <Section title="Where the money goes" hint="Every sale is split automatically at checkout.">
            <dl className="space-y-2 text-sm">
              <Line label="Gross sales" value={formatMoney(data.gross, currency)} />
              <Line label={`Platform fee (${(backend.health.feeBps / 100).toFixed(backend.health.feeBps % 100 ? 1 : 0)}%)`} value={"-" + formatMoney(data.platformFees, currency)} />
              <Line label="Affiliate commissions" value={"-" + formatMoney(data.affiliateCommissions, currency)} />
              <div className="flex justify-between border-t border-white/10 pt-2 font-semibold">
                <dt>Your net payout</dt>
                <dd className="tabular-nums text-emerald">{formatMoney(data.netPayout, currency)}</dd>
              </div>
            </dl>
          </Section>
          <Section title="Top-performing links" hint="Clicks on your page, sales and revenue per item.">
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-white/40">
                    <th className="px-2 py-2 font-medium">Item</th>
                    <th className="px-2 py-2 text-right font-medium">Clicks</th>
                    <th className="px-2 py-2 text-right font-medium">Sales</th>
                    <th className="px-2 py-2 text-right font-medium">Conv.</th>
                    <th className="px-2 py-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((p) => (
                    <tr key={p.productId} className="border-t border-white/5">
                      <td className="max-w-[240px] truncate px-2 py-2.5">
                        <span className="mr-2">{p.emoji}</span>
                        {p.title}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-white/70">{p.clicks}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-white/70">{p.sales}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-white/70">{p.clicks ? pct(p.conversion) : "—"}</td>
                      <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{formatMoney(p.revenue, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-white/55">{label}</dt>
      <dd className="tabular-nums text-white/80">{value}</dd>
    </div>
  );
}

/** One series, so no legend: gold bars from a shared baseline, recessive axis, hover tooltip per bar. */
function RevenueBars({ series, currency }: { series: Analytics["series"]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...series.map((s) => s.gross), 1);
  const W = 720, H = 180, pad = 24;
  const bw = (W - pad) / series.length;
  const empty = series.every((s) => s.gross === 0);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="h-52 w-full" role="img" aria-label={`Revenue per day. Peak ${formatMoney(max, currency)}.`}>
        <line x1={pad} x2={W} y1={H} y2={H} stroke="rgb(255 255 255 / 0.12)" />
        <line x1={pad} x2={W} y1={H / 2} y2={H / 2} stroke="rgb(255 255 255 / 0.05)" />
        <text x={0} y={10} fill="rgb(255 255 255 / 0.35)" fontSize="11">{empty ? "" : formatMoney(max, currency).replace(/\.\d+$/, "")}</text>
        {series.map((s, i) => {
          const h = s.gross ? Math.max(4, (s.gross / max) * (H - 16)) : 0;
          const x = pad + i * bw + 1;
          const w = Math.max(2, bw - 2);
          return (
            <g key={s.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad + i * bw} y={0} width={bw} height={H} fill="transparent" />
              {h > 0 && <path d={`M${x},${H} v${-(h - 4)} q0,-4 4,-4 h${w - 8 > 0 ? w - 8 : 0} q4,0 4,4 v${h - 4} z`} fill={hover === i ? "#fbbf24" : "#f59e0b"} />}
              {(i === 0 || i === series.length - 1 || i === Math.floor(series.length / 2)) && (
                <text x={x + w / 2} y={H + 16} textAnchor="middle" fill="rgb(255 255 255 / 0.35)" fontSize="11">
                  {s.day.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {empty && <p className="absolute inset-0 grid place-items-center text-sm text-white/35">No paid orders in this period yet.</p>}
      {hover != null && (
        <div className="glass-strong pointer-events-none absolute top-0 rounded-xl px-3 py-2 text-xs" style={{ left: `${Math.min(80, (hover / series.length) * 100)}%` }}>
          <p className="text-white/50">{series[hover].day}</p>
          <p className="font-semibold text-white">{formatMoney(series[hover].gross, currency)}</p>
          <p className="text-white/50">
            {series[hover].sales} sales · {series[hover].views} views
          </p>
        </div>
      )}
    </div>
  );
}
