import { Errors } from './errors.js';
/** Preset rules. Tune per app; the point is that every route class has *some* explicit budget. */
export const Rules = {
    api: { limit: 120, windowMs: 60_000 },
    authIp: { limit: 20, windowMs: 15 * 60_000 },
    loginPerIdentifier: { limit: 8, windowMs: 15 * 60_000 },
    otpSendPerPhone: { limit: 3, windowMs: 10 * 60_000 },
    otpSendPerIp: { limit: 10, windowMs: 60 * 60_000 },
    passwordReset: { limit: 3, windowMs: 60 * 60_000 },
    payInit: { limit: 10, windowMs: 10 * 60_000 },
    webhookIp: { limit: 600, windowMs: 60_000 },
};
/**
 * Sliding-window-counter limiter: weighted blend of the current and previous fixed window.
 * Avoids the 2x burst at fixed-window boundaries with only two counters per key.
 */
export class RateLimiter {
    store;
    opts;
    constructor(store, opts = {}) {
        this.store = store;
        this.opts = opts;
    }
    async check(name, id, rule, failMode = this.opts.failMode ?? 'open') {
        const now = (this.opts.now ?? Date.now)();
        const idx = Math.floor(now / rule.windowMs);
        const resetAt = (idx + 1) * rule.windowMs;
        try {
            const base = `rl:${name}:${id}`;
            const cur = await this.store.incr(`${base}:${idx}`, rule.windowMs * 2);
            const prevRaw = await this.store.get(`${base}:${idx - 1}`);
            const elapsed = (now - idx * rule.windowMs) / rule.windowMs;
            const weighted = cur.count + Number(prevRaw ?? 0) * (1 - elapsed);
            const allowed = weighted <= rule.limit;
            return {
                allowed, limit: rule.limit, remaining: Math.max(0, Math.floor(rule.limit - weighted)), resetAt,
                retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000)),
            };
        }
        catch (e) {
            this.opts.onStoreError?.(e);
            // fail-closed for credential endpoints (an attacker who can knock out Redis must not get unlimited guesses).
            const ok = failMode === 'open';
            return { allowed: ok, limit: rule.limit, remaining: ok ? 1 : 0, resetAt, retryAfterSec: ok ? 0 : 5 };
        }
    }
    /** Throws 429 when exceeded. Returns the result so callers can set RateLimit-* headers. */
    async enforce(name, id, rule, failMode) {
        const r = await this.check(name, id, rule, failMode);
        if (!r.allowed)
            throw Errors.tooMany(r.retryAfterSec);
        return r;
    }
}
export function rateLimitHeaders(r) {
    return {
        'RateLimit-Limit': String(r.limit), 'RateLimit-Remaining': String(r.remaining),
        'RateLimit-Reset': String(Math.max(0, Math.ceil((r.resetAt - Date.now()) / 1000))),
    };
}
