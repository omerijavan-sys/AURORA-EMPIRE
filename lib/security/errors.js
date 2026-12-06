/**
 * Error model. Everything thrown to a client is an AppError; anything else is
 * converted to an opaque 500 so stack traces, SQL errors and file paths never leak.
 */
export class AppError extends Error {
    status;
    code;
    details;
    headers;
    constructor(status, code, message, details, headers) {
        super(message);
        this.status = status;
        this.code = code;
        this.details = details;
        this.headers = headers;
        this.name = 'AppError';
    }
}
export const Errors = {
    badRequest: (msg = 'Invalid request', details) => new AppError(400, 'bad_request', msg, details),
    unauthorized: (msg = 'Authentication required') => new AppError(401, 'unauthorized', msg, undefined, { 'WWW-Authenticate': 'Bearer' }),
    forbidden: (msg = 'Forbidden') => new AppError(403, 'forbidden', msg),
    notFound: (msg = 'Not found') => new AppError(404, 'not_found', msg),
    methodNotAllowed: (allowed) => new AppError(405, 'method_not_allowed', 'Method not allowed', undefined, { Allow: allowed.join(', ') }),
    conflict: (msg = 'Conflict') => new AppError(409, 'conflict', msg),
    payloadTooLarge: () => new AppError(413, 'payload_too_large', 'Payload too large'),
    unsupportedMediaType: () => new AppError(415, 'unsupported_media_type', 'Content-Type must be application/json'),
    validation: (issues) => new AppError(422, 'validation_failed', 'Validation failed', issues),
    tooMany: (retryAfterSec, code = 'rate_limited') => new AppError(429, code, 'Too many requests', undefined, { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterSec))) }),
    internal: () => new AppError(500, 'internal_error', 'Internal error'),
    unavailable: () => new AppError(503, 'unavailable', 'Service temporarily unavailable'),
};
/** Convert any thrown value into a safe JSON Response. Internals go to the logger only. */
export function toSafeResponse(err, requestId, logger) {
    if (err instanceof AppError) {
        const body = { error: { code: err.code, message: err.message, requestId } };
        if (err.details !== undefined)
            body.error.details = err.details;
        return new Response(JSON.stringify(body), {
            status: err.status,
            headers: { 'content-type': 'application/json; charset=utf-8', ...(err.headers ?? {}) },
        });
    }
    // Unknown error: log server-side with the real cause, return nothing useful to the caller.
    logger?.error('unhandled_error', {
        requestId,
        name: err instanceof Error ? err.name : typeof err,
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
    });
    return new Response(JSON.stringify({ error: { code: 'internal_error', message: 'Internal error', requestId } }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
