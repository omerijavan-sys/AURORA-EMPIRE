import { randomToken } from '../crypto.js';
export const newNonce = () => randomToken(16);
/** Strict, nonce-based CSP: no 'unsafe-inline' / 'unsafe-eval' for scripts. 'strict-dynamic' lets trusted scripts load their chunks. */
export function buildCsp(o = {}) {
    const d = {
        'default-src': ["'self'"],
        'script-src': ["'self'", ...(o.nonce ? [`'nonce-${o.nonce}'`, "'strict-dynamic'"] : []), ...(o.scriptSrc ?? [])],
        'style-src': ["'self'", ...(o.styleUnsafeInline ?? true ? ["'unsafe-inline'"] : o.nonce ? [`'nonce-${o.nonce}'`] : [])],
        'img-src': ["'self'", 'data:', 'blob:', ...(o.imgSrc ?? [])],
        'font-src': ["'self'"],
        'connect-src': ["'self'", ...(o.connectSrc ?? [])],
        'frame-src': o.frameSrc?.length ? o.frameSrc : ["'none'"],
        'object-src': ["'none'"], 'base-uri': ["'none'"], 'form-action': ["'self'"], 'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': [],
    };
    let s = Object.entries(d).map(([k, v]) => [k, ...v].join(' ')).join('; ');
    if (o.reportUri)
        s += `; report-uri ${o.reportUri}`;
    return s;
}
const PERMISSIONS = 'camera=(), microphone=(), geolocation=(), payment=(self), usb=(), interest-cohort=()';
export function securityHeaders(o = {}) {
    const h = {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY', // legacy twin of CSP frame-ancestors
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': o.permissionsPolicy ?? PERMISSIONS,
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Resource-Policy': 'same-site',
        'X-DNS-Prefetch-Control': 'off',
        'X-Permitted-Cross-Domain-Policies': 'none',
        'Content-Security-Policy': o.csp ?? (o.kind === 'page' ? buildCsp() : "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"),
    };
    if (o.kind !== 'page')
        h['Cache-Control'] = 'no-store';
    if (o.hsts !== false) {
        const c = typeof o.hsts === 'object' ? o.hsts : {};
        h['Strict-Transport-Security'] = `max-age=${c.maxAgeSec ?? 63072000}; includeSubDomains${c.preload ? '; preload' : ''}`;
    }
    return { ...h, ...(o.extra ?? {}) };
}
/** Returns a NEW Response (Response headers from fetch() are immutable). Existing headers set by the route win only if not security-critical. */
export function applySecurityHeaders(res, o = {}, extra = {}) {
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries({ ...securityHeaders(o), ...extra }))
        headers.set(k, v);
    headers.delete('x-powered-by');
    headers.delete('server');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
