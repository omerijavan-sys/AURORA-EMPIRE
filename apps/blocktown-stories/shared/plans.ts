/** What is on the price list. The database (video_plans, video_plan_limits) decides what is charged and allowed; keep the two alike. */
export type PlanId = 'creator_week' | 'creator_month' | 'studio_month';
export type Tier = 'free' | 'creator' | 'studio';
export const TIER_NAMES: Record<Tier | 'admin', string> = { free: 'Free', creator: 'Creator', studio: 'Studio', admin: 'Admin' };
export const PRICES: Record<PlanId, { tier: Tier; kes: number; per: 'week' | 'month' }> = {
  creator_week: { tier: 'creator', kes: 299, per: 'week' }, creator_month: { tier: 'creator', kes: 799, per: 'month' }, studio_month: { tier: 'studio', kes: 1499, per: 'month' },
};
export const planName = (id: string) => { const p = PRICES[id as PlanId]; return p ? `${TIER_NAMES[p.tier]}, 1 ${p.per}` : id; };
export const kes = (n: number) => `KES ${n.toLocaleString('en-US')}`;
export const TIERS: Array<{ tier: Tier; line: string; points: string[] }> = [
  { tier: 'free', line: 'Try it out', points: ['2 videos a day', '720p with a small watermark', 'One-off stories and Part 1 of a series', '6 places in town', 'Normal queue'] },
  { tier: 'creator', line: 'For your own channel', points: ['30 videos a day', '1080p, no watermark', 'Series: Part 2, 3, 4 and on', 'All 10 places and the returning characters', 'Goes first when it is busy'] },
  { tier: 'studio', line: 'For teams and clients', points: ['100 videos a day', '1080p, no watermark', 'Everything in Creator', 'Fastest: hardly ever waits', 'Commercial use for clients', 'New features first'] },
];
