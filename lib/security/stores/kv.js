export class MemoryKV {
    now;
    m = new Map();
    constructor(now = Date.now) {
        this.now = now;
    }
    live(key) {
        const e = this.m.get(key);
        if (e && e.exp <= this.now()) {
            this.m.delete(key);
            return undefined;
        }
        return e;
    }
    async incr(key, ttlMs) {
        const e = this.live(key);
        if (!e) {
            const exp = this.now() + ttlMs;
            this.m.set(key, { v: '1', exp });
            this.gc();
            return { count: 1, expiresAt: exp };
        }
        e.v = String(Number(e.v) + 1);
        return { count: Number(e.v), expiresAt: e.exp };
    }
    async get(key) { return this.live(key)?.v ?? null; }
    async set(key, value, ttlMs) { this.m.set(key, { v: value, exp: this.now() + ttlMs }); this.gc(); }
    async setNX(key, value, ttlMs) {
        if (this.live(key))
            return false;
        await this.set(key, value, ttlMs);
        return true;
    }
    async del(key) { this.m.delete(key); }
    gc() {
        if (this.m.size < 5000)
            return;
        const t = this.now();
        for (const [k, e] of this.m)
            if (e.exp <= t)
                this.m.delete(k);
    }
}
/** Upstash Redis over REST: works on Vercel Edge, Cloudflare Workers, Deno, Node. */
export class UpstashKV {
    cfg;
    constructor(cfg) {
        this.cfg = cfg;
        if (!/^https:\/\//.test(cfg.url))
            throw new Error('Upstash URL must be https');
    }
    k = (key) => `${this.cfg.prefix ?? 'sec'}:${key}`;
    async pipeline(cmds) {
        const res = await fetch(`${this.cfg.url.replace(/\/$/, '')}/pipeline`, {
            method: 'POST',
            headers: { authorization: `Bearer ${this.cfg.token}`, 'content-type': 'application/json' },
            body: JSON.stringify(cmds),
            signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 1500),
        });
        if (!res.ok)
            throw new Error(`kv_http_${res.status}`);
        const out = (await res.json());
        const bad = out.find((r) => r.error);
        if (bad)
            throw new Error('kv_command_error');
        return out.map((r) => r.result);
    }
    async incr(key, ttlMs) {
        const k = this.k(key);
        const [count, , pttl] = await this.pipeline([['INCR', k], ['PEXPIRE', k, ttlMs, 'NX'], ['PTTL', k]]);
        return { count: Number(count), expiresAt: Date.now() + (Number(pttl) > 0 ? Number(pttl) : ttlMs) };
    }
    async get(key) { return (await this.pipeline([['GET', this.k(key)]]))[0] ?? null; }
    async set(key, value, ttlMs) { await this.pipeline([['SET', this.k(key), value, 'PX', ttlMs]]); }
    async setNX(key, value, ttlMs) {
        return (await this.pipeline([['SET', this.k(key), value, 'PX', ttlMs, 'NX']]))[0] === 'OK';
    }
    async del(key) { await this.pipeline([['DEL', this.k(key)]]); }
}
