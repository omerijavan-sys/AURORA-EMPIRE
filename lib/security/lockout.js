import { Errors } from './errors.js';
import { randomDigits, hmacHex, timingSafeEqual } from './crypto.js';
import { RateLimiter, Rules } from './ratelimit.js';
/**
 * Progressive brute-force protection.
 *  - (identifier, ip) pair: 5 failures -> cooldown 1m, 2m, 4m ... capped at 1h. Stops one attacker without locking the victim out.
 *  - identifier alone:     15 failures from anywhere -> cooldown. Stops credential-stuffing botnets; cooldown is
 *    capped lower so an attacker can't permanently DoS a real user. Pair this with CAPTCHA/step-up in the UI.
 * Callers MUST return the same generic error for "unknown user" and "wrong password".
 */
export class LoginGuard {
    store;
    o;
    constructor(store, opts = {}) {
        this.store = store;
        this.o = { perPairThreshold: 5, perIdentifierThreshold: 15, failureWindowMs: 15 * 60_000,
            baseCooldownMs: 60_000, maxCooldownMs: 60 * 60_000, ...opts };
    }
    keys(id, ip) {
        const ident = id.trim().toLowerCase();
        return { pair: `lk:p:${ident}:${ip}`, ident: `lk:i:${ident}` };
    }
    /** Throws 429 while a cooldown is active. Call BEFORE touching the password hash. */
    async assertNotLocked(identifier, ip) {
        const k = this.keys(identifier, ip);
        for (const key of [k.pair, k.ident]) {
            const until = Number((await this.store.get(`${key}:lock`)) ?? 0);
            if (until > Date.now())
                throw Errors.tooMany((until - Date.now()) / 1000, 'account_cooldown');
        }
    }
    /** Returns true if this failure triggered a lockout (so the caller can emit an auth.lockout audit event). */
    async recordFailure(identifier, ip) {
        const k = this.keys(identifier, ip);
        let locked = false;
        for (const [key, threshold, cap] of [
            [k.pair, this.o.perPairThreshold, this.o.maxCooldownMs],
            [k.ident, this.o.perIdentifierThreshold, Math.min(this.o.maxCooldownMs, 15 * 60_000)],
        ]) {
            const { count } = await this.store.incr(`${key}:fail`, this.o.failureWindowMs);
            if (count >= threshold) {
                const { count: strikes } = await this.store.incr(`${key}:strikes`, 24 * 3600_000);
                const cooldown = Math.min(cap, this.o.baseCooldownMs * 2 ** (strikes - 1));
                await this.store.set(`${key}:lock`, String(Date.now() + cooldown), cooldown);
                await this.store.del(`${key}:fail`);
                locked = true;
            }
        }
        return locked;
    }
    async recordSuccess(identifier, ip) {
        const k = this.keys(identifier, ip);
        await Promise.all([k.pair, k.ident].flatMap((key) => [this.store.del(`${key}:fail`), this.store.del(`${key}:strikes`), this.store.del(`${key}:lock`)]));
    }
}
export class OtpService {
    store;
    o;
    limiter;
    constructor(store, opts) {
        this.store = store;
        if (opts.secret.length < 32)
            throw new Error('OTP secret must be >= 32 chars');
        this.o = { ttlMs: 5 * 60_000, maxAttempts: 5, digits: 6, ...opts };
        this.limiter = new RateLimiter(store, { failMode: 'closed' });
    }
    h = (purpose, id, code) => hmacHex('SHA-256', this.o.secret, `${purpose}|${id}|${code}`);
    /**
     * Generates and stores an OTP (only an HMAC is stored). Enforces per-identifier AND per-IP send limits
     * (SMS pumping / toll-fraud defence). Caller sends `code` via SMS/WhatsApp; never log or return it.
     */
    async issue(purpose, identifier, ip) {
        await this.limiter.enforce(`otp-send-id:${purpose}`, identifier, Rules.otpSendPerPhone, 'closed');
        await this.limiter.enforce(`otp-send-ip:${purpose}`, ip, Rules.otpSendPerIp, 'closed');
        const code = randomDigits(this.o.digits);
        const expiresAt = Date.now() + this.o.ttlMs;
        await this.store.set(`otp:${purpose}:${identifier}`, await this.h(purpose, identifier, code), this.o.ttlMs);
        await this.store.del(`otp:att:${purpose}:${identifier}`);
        return { code, expiresAt };
    }
    /** One-time: a correct code is deleted immediately. After maxAttempts wrong guesses the code is destroyed. */
    async verify(purpose, identifier, code) {
        const stored = await this.store.get(`otp:${purpose}:${identifier}`);
        if (!stored)
            return false;
        const { count } = await this.store.incr(`otp:att:${purpose}:${identifier}`, this.o.ttlMs);
        if (count > this.o.maxAttempts) {
            await this.store.del(`otp:${purpose}:${identifier}`);
            return false;
        }
        const ok = timingSafeEqual(stored, await this.h(purpose, identifier, code));
        if (ok)
            await Promise.all([this.store.del(`otp:${purpose}:${identifier}`), this.store.del(`otp:att:${purpose}:${identifier}`)]);
        return ok;
    }
}
