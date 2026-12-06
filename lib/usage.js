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
  return u;
}
