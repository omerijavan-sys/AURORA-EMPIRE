// Aura Code allowance per signed-in user: 6 prompts and 2 new sites a day, counted from midnight Kenya time (UTC+3).
// Tokens are an estimate (about 4 characters each) of what each AI request used, so use can be watched per person.
export const LIMITS = { prompts: 6, sites: 2 };
const EAT = 3 * 3600_000;
export const dayKey = (ms = Date.now()) => new Date(ms + EAT).toISOString().slice(0, 10);
export const nextMidnight = (ms = Date.now()) => new Date(Math.floor((ms + EAT) / 86_400_000 + 1) * 86_400_000 - EAT).toISOString();
export const estTokens = text => Math.ceil((typeof text === 'string' ? text : JSON.stringify(text ?? '')).length / 4);
const path = (user, day) => `usage/${user}/${day}.json`;

const blank = day => ({ day, prompts: 0, sites: 0, tokensIn: 0, tokensOut: 0, log: [] });

export async function readUsage(store, user, ms = Date.now()) {
  const day = dayKey(ms);
  const u = await store.get(path(user, day));
  return u && u.day === day ? { ...blank(day), ...u } : blank(day);
}

// What the page shows: what is left, what was used, and when it resets.
export const view = (u, ms = Date.now()) => ({
  prompts: u.prompts, promptsLeft: Math.max(0, LIMITS.prompts - u.prompts), promptLimit: LIMITS.prompts,
  sites: u.sites, sitesLeft: Math.max(0, LIMITS.sites - u.sites), siteLimit: LIMITS.sites,
  tokens: u.tokensIn + u.tokensOut, tokensIn: u.tokensIn, tokensOut: u.tokensOut, resetsAt: nextMidnight(ms),
});

// null when allowed, otherwise the plain sentence to show.
export function blocked(u, { newSite }) {
  if (u.prompts >= LIMITS.prompts) return `You have used your ${LIMITS.prompts} Aura Code prompts for today. They come back at midnight (Kenya time).`;
  if (newSite && u.sites >= LIMITS.sites) return `You have built your ${LIMITS.sites} new sites for today. You can still change them, and a new site is allowed again at midnight (Kenya time).`;
  return null;
}

export async function charge(store, user, { newSite, tokensIn, tokensOut, kind }, ms = Date.now()) {
  const u = await readUsage(store, user, ms);
  u.prompts += 1; if (newSite) u.sites += 1;
  u.tokensIn += tokensIn; u.tokensOut += tokensOut;
  u.log = [...u.log, { at: new Date(ms).toISOString(), kind, newSite: !!newSite, in: tokensIn, out: tokensOut }].slice(-20);
  await store.put(path(user, u.day), u);
  // a small per-day index so the admin page can list everyone's use without walking every file
  await store.put(`usage-day/${u.day}/${user}.json`, { user, prompts: u.prompts, sites: u.sites, tokensIn: u.tokensIn, tokensOut: u.tokensOut, last: new Date(ms).toISOString() });
  return u;
}

// Admin view: everyone's use on one day (with their recent requests) and a 7-day trend.
export async function adminReport(store, day, ms = Date.now()) {
  const days = Array.from({ length: 7 }, (_, i) => dayKey(ms - i * 86_400_000));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) day = days[0];
  const summaries = async d => (await Promise.all((await store.list(`usage-day/${d}/`)).map(k => store.get(k)))).filter(Boolean);
  const rows = [];
  for (const s of await summaries(day)) {
    const full = await store.get(path(s.user, day));
    const live = (await store.list(`owners/${s.user}/`)).length;
    rows.push({ ...s, tokens: s.tokensIn + s.tokensOut, live, atLimit: s.prompts >= LIMITS.prompts, log: (full?.log ?? []).slice(-20).reverse() });
  }
  rows.sort((a, b) => b.tokens - a.tokens);
  const trend = [];
  for (const d of days) {
    const list = d === day ? rows : await summaries(d);
    trend.push({ day: d, users: list.length, prompts: list.reduce((n, r) => n + r.prompts, 0), sites: list.reduce((n, r) => n + r.sites, 0), tokens: list.reduce((n, r) => n + r.tokensIn + r.tokensOut, 0) });
  }
  const total = { users: rows.length, prompts: rows.reduce((n, r) => n + r.prompts, 0), sites: rows.reduce((n, r) => n + r.sites, 0), tokens: rows.reduce((n, r) => n + r.tokens, 0), atLimit: rows.filter(r => r.atLimit).length };
  return { day, today: days[0], days, limits: LIMITS, total, rows, trend: trend.reverse() };
}
