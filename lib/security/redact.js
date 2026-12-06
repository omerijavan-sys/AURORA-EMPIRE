/** Deep redaction for logs/audit. Default-deny on anything that looks like a credential or PII. */
const SECRET_KEY = /pass(word|phrase)?|secret|token|authorization|cookie|api[-_]?key|apikey|otp|\bpin\b|cvv|cvc|card|signature|private|credential|session|refresh|passkey|consumer[-_]?(key|secret)|service[-_]?role|seed/i;
const PII_KEY = /e[-_]?mail|phone|msisdn|mobile|id[-_]?number|national[-_]?id|passport|dob|birth|address|account[-_]?number|iban/i;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const KEYLIKE_RE = /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
export const maskEmail = (e) => e.replace(/^(.)[^@]*(@.*)$/, '$1***$2');
export const maskPhone = (p) => (p.length > 6 ? `${p.slice(0, 4)}${'*'.repeat(p.length - 6)}${p.slice(-2)}` : '***');
export function redactString(s) {
    return s
        .replace(JWT_RE, '[REDACTED_JWT]')
        .replace(BEARER_RE, '$1 [REDACTED]')
        .replace(KEYLIKE_RE, '[REDACTED_KEY]')
        .replace(EMAIL_RE, (m) => maskEmail(m));
}
export function redact(value, extraKeys = [], depth = 0, seen = new WeakSet()) {
    if (depth > 8)
        return '[DEPTH]';
    if (typeof value === 'string')
        return redactString(value.length > 2000 ? value.slice(0, 2000) + '…' : value);
    if (value === null || typeof value !== 'object')
        return value;
    if (seen.has(value))
        return '[CIRCULAR]';
    seen.add(value);
    if (value instanceof Error)
        return { name: value.name, message: redactString(value.message) };
    if (Array.isArray(value))
        return value.slice(0, 50).map((v) => redact(v, extraKeys, depth + 1, seen));
    const out = {};
    for (const [k, v] of Object.entries(value)) {
        if (SECRET_KEY.test(k) || extraKeys.some((r) => r.test(k)))
            out[k] = '[REDACTED]';
        else if (PII_KEY.test(k) && typeof v === 'string')
            out[k] = /@/.test(v) ? maskEmail(v) : maskPhone(v);
        else
            out[k] = redact(v, extraKeys, depth + 1, seen);
    }
    return out;
}
