/** Edge-safe crypto helpers built only on Web Crypto (works in Node 20+, Deno, Workers, Vercel Edge). */
const enc = new TextEncoder();
const dec = new TextDecoder();
const bytes = (s) => (typeof s === 'string' ? enc.encode(s) : new Uint8Array(s));
export function toHex(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let out = '';
    for (const b of u)
        out += b.toString(16).padStart(2, '0');
    return out;
}
export function fromHex(hex) {
    if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex))
        throw new Error('invalid hex');
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++)
        out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
}
export function toBase64Url(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (const b of u)
        s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromBase64Url(s) {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++)
        out[i] = bin.charCodeAt(i);
    return out;
}
export function randomBytes(n) {
    return crypto.getRandomValues(new Uint8Array(n));
}
/** URL-safe random token. 32 bytes = 256 bits of entropy. */
export const randomToken = (nBytes = 32) => toBase64Url(randomBytes(nBytes));
/** Unbiased random integer in [0, max). */
export function randomInt(max) {
    if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32)
        throw new RangeError('max out of range');
    const limit = Math.floor(2 ** 32 / max) * max;
    const buf = new Uint32Array(1);
    for (;;) {
        crypto.getRandomValues(buf);
        if (buf[0] < limit)
            return buf[0] % max;
    }
}
export const randomDigits = (n) => Array.from({ length: n }, () => randomInt(10)).join('');
export async function sha256Hex(data) {
    return toHex(await crypto.subtle.digest('SHA-256', bytes(data)));
}
export async function hmac(algo, secret, data) {
    const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: algo }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(data)));
}
export const hmacHex = async (algo, secret, data) => toHex(await hmac(algo, secret, data));
/** Constant-time string comparison (no early exit, length folded into the result). */
export function timingSafeEqual(a, b) {
    const x = enc.encode(a);
    const y = enc.encode(b);
    let diff = x.length ^ y.length;
    const n = Math.max(x.length, y.length);
    for (let i = 0; i < n; i++)
        diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
    return diff === 0;
}
/** HMAC "blind index": deterministic, keyed lookup value so you can search encrypted fields without storing plaintext. */
export const blindIndex = (secret, value, purpose) => hmacHex('SHA-256', secret, `${purpose}\u0000${value.trim().toLowerCase()}`);
const keyCache = new Map();
async function aesKey(ring, kid) {
    const raw = ring.keys[kid];
    if (!raw)
        throw new Error('unknown encryption key id');
    const ck = `${kid}:${raw}`;
    let k = keyCache.get(ck);
    if (!k) {
        const material = fromBase64Url(raw);
        if (material.length !== 32)
            throw new Error('encryption key must be 32 bytes');
        k = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
        keyCache.set(ck, k);
    }
    return k;
}
export const generateEncryptionKey = () => toBase64Url(randomBytes(32));
/**
 * Encrypt a PII field. `aad` binds the ciphertext to its context (e.g. `profiles.phone:<rowId>`)
 * so a ciphertext copied to another row/column fails to decrypt.
 * Format: v1.<kid>.<iv>.<ciphertext+tag>
 */
export async function encryptField(plaintext, ring, aad = '') {
    const iv = randomBytes(12);
    const key = await aesKey(ring, ring.current);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(aad) }, key, bytes(plaintext));
    return `v1.${ring.current}.${toBase64Url(iv)}.${toBase64Url(ct)}`;
}
export async function decryptField(payload, ring, aad = '') {
    const [v, kid, iv, ct] = payload.split('.');
    if (v !== 'v1' || !kid || !iv || !ct)
        throw new Error('invalid ciphertext');
    const key = await aesKey(ring, kid);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(iv), additionalData: bytes(aad) }, key, fromBase64Url(ct));
    return dec.decode(pt);
}
