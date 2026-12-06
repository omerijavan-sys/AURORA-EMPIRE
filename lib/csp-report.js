// Collects Content-Security-Policy violation reports so the policy can be tightened from real data.
// Always answers 204 (never helps a prober), keeps only a few short fields, and strips query strings (they can carry tokens).
const CLEAN = value => {
  if (typeof value !== 'string') return undefined;
  try { const u = new URL(value); return `${u.origin}${u.pathname}`.slice(0, 200); } catch { return value.slice(0, 80); }
};

export function summarize(raw) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return []; }
  const list = Array.isArray(parsed) ? parsed.map(r => r?.body) : [parsed?.['csp-report']];
  return list.filter(Boolean).slice(0, 5).map(r => ({
    directive: String(r['effective-directive'] ?? r.effectiveDirective ?? r['violated-directive'] ?? '').slice(0, 60),
    blocked: CLEAN(r['blocked-uri'] ?? r.blockedURL),
    page: CLEAN(r['document-uri'] ?? r.documentURL),
    source: CLEAN(r['source-file'] ?? r.sourceFile),
    disposition: String(r.disposition ?? 'report').slice(0, 10),
  }));
}

export function createCspReportHandler({ log = line => console.log(JSON.stringify(line)) } = {}) {
  return async function handle(request) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    for (const report of summarize(await request.text())) log({ event: 'csp.violation', ...report });
    return new Response(null, { status: 204 });
  };
}
