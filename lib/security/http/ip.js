const V4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const V6 = /^[0-9a-f:.]{2,45}$/i;
export const isValidIp = (s) => V4.test(s) || (s.includes(':') && V6.test(s));
/**
 * Never trust a raw `X-Forwarded-For`: the left-most value is attacker-controlled. You must tell the library which
 * proxy layer sits in front of you; anything else yields 'unknown'.
 */
export function getClientIp(req, proxy = { type: 'none' }) {
    const h = req.headers;
    let raw = null;
    switch (proxy.type) {
        case 'cloudflare':
            raw = h.get('cf-connecting-ip');
            break;
        case 'vercel':
            raw = h.get('x-real-ip') ?? h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ?? null;
            break;
        case 'fly':
            raw = h.get('fly-client-ip');
            break;
        case 'netlify':
            raw = h.get('x-nf-client-connection-ip');
            break;
        case 'xff': {
            const parts = (h.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
            raw = parts[parts.length - proxy.trustedHops] ?? null;
            break;
        }
        default: raw = null;
    }
    return raw && isValidIp(raw) ? raw.toLowerCase() : 'unknown';
}
