/**
 * Client-side header / configuration audit. Input is pasted by the developer:
 * raw response headers (curl -I), a vercel.json, or a supabase/config.toml.
 * Nothing is fetched; nothing leaves the browser.
 */
import type { Finding, PassedCheck, Severity } from './secretScanner';

export interface ConfigAudit {
  findings: Finding[];
  passed: PassedCheck[];
  kind: 'headers' | 'vercel' | 'supabase-toml' | 'none';
}

interface H {
  name: string;
  value: string;
  line: number;
}

function mk(ruleId: string, severity: Severity, title: string, why: string, fix: string, line = 0, evidence = ''): Finding {
  return { id: `${ruleId}:${line}`, ruleId, category: 'Config', severity, title, line, evidence, why, fix };
}

function maskCookie(v: string): string {
  const [pair, ...rest] = v.split(';');
  const eq = pair.indexOf('=');
  if (eq < 0) return v;
  const val = pair.slice(eq + 1);
  return `${pair.slice(0, eq + 1)}${val.length > 4 ? `${val.slice(0, 2)}••••(${val.length})` : '••••'};${rest.join(';')}`.slice(0, 160);
}

function auditHeaders(hs: H[]): ConfigAudit {
  const f: Finding[] = [];
  const passed: PassedCheck[] = [];
  const get = (n: string) => hs.filter((h) => h.name === n);
  const one = (n: string) => get(n)[0];

  const hsts = one('strict-transport-security');
  if (!hsts) {
    f.push(mk('hdr-hsts', 'warning', 'Missing Strict-Transport-Security (HSTS)', 'Without HSTS, browsers may use plain http on first visit and be downgraded by an attacker.', 'Add: Strict-Transport-Security: max-age=63072000; includeSubDomains; preload'));
  } else {
    const age = Number(/max-age=(\d+)/i.exec(hsts.value)?.[1] ?? 0);
    if (age < 15552000) f.push(mk('hdr-hsts-short', 'warning', 'HSTS max-age is under 180 days', 'A short HSTS window weakens downgrade protection.', 'Use max-age=63072000; includeSubDomains.', hsts.line, `${hsts.name}: ${hsts.value}`));
    else passed.push({ ruleId: 'hdr-hsts', title: 'HSTS is set with a long max-age' });
  }

  const csp = one('content-security-policy');
  if (!csp) {
    f.push(mk('hdr-csp', 'warning', 'Missing Content-Security-Policy', 'CSP limits where scripts can load from and is the main defence-in-depth against XSS.', "Add a CSP such as: default-src 'self'; script-src 'self'; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'"));
  } else {
    const v = csp.value;
    if (/script-src[^;]*'unsafe-(inline|eval)'/i.test(v) || (/default-src[^;]*'unsafe-(inline|eval)'/i.test(v) && !/script-src/i.test(v))) {
      f.push(mk('hdr-csp-unsafe', 'warning', "CSP allows 'unsafe-inline' or 'unsafe-eval' scripts", 'These keywords largely cancel CSP’s XSS protection.', "Remove 'unsafe-inline'/'unsafe-eval' for scripts; use nonces or hashes.", csp.line, `${csp.name}: ${v.slice(0, 140)}`));
    } else if (/(script-src|default-src)[^;]*\s\*(\s|;|$)/i.test(v)) {
      f.push(mk('hdr-csp-wild', 'warning', 'CSP allows scripts from any origin (*)', 'A wildcard source defeats the point of the policy.', 'List exact script origins.', csp.line, `${csp.name}: ${v.slice(0, 140)}`));
    } else passed.push({ ruleId: 'hdr-csp', title: 'Content-Security-Policy is set without unsafe script sources' });
  }

  if (one('x-content-type-options')?.value.toLowerCase().includes('nosniff')) passed.push({ ruleId: 'hdr-nosniff', title: 'X-Content-Type-Options: nosniff' });
  else f.push(mk('hdr-nosniff', 'warning', 'Missing X-Content-Type-Options: nosniff', 'Browsers may MIME-sniff uploads into executable content.', 'Add: X-Content-Type-Options: nosniff'));

  const xfo = one('x-frame-options');
  if (xfo || /frame-ancestors/i.test(csp?.value ?? '')) passed.push({ ruleId: 'hdr-frame', title: 'Clickjacking protection (X-Frame-Options / frame-ancestors)' });
  else f.push(mk('hdr-frame', 'warning', 'No clickjacking protection', 'Without frame-ancestors or X-Frame-Options your pages can be embedded in hostile sites.', "Add CSP frame-ancestors 'none' (or 'self') and X-Frame-Options: DENY."));

  if (one('referrer-policy')) passed.push({ ruleId: 'hdr-referrer', title: 'Referrer-Policy is set' });
  else f.push(mk('hdr-referrer', 'warning', 'Missing Referrer-Policy', 'Full URLs (possibly with tokens in the query) can leak to third parties.', 'Add: Referrer-Policy: strict-origin-when-cross-origin'));

  if (one('permissions-policy')) passed.push({ ruleId: 'hdr-permissions', title: 'Permissions-Policy is set' });
  else f.push(mk('hdr-permissions', 'warning', 'Missing Permissions-Policy', 'Camera, microphone and geolocation access should be explicitly limited.', 'Add: Permissions-Policy: camera=(), microphone=(), geolocation=()'));

  const acao = one('access-control-allow-origin');
  if (acao?.value.trim() === '*') {
    const creds = one('access-control-allow-credentials')?.value.toLowerCase().includes('true');
    f.push(mk(creds ? 'hdr-cors-creds' : 'hdr-cors-wild', creds ? 'critical' : 'warning', creds ? 'CORS wildcard with credentials' : 'CORS allows any origin (*)', 'Any website can read responses from this endpoint in a visitor’s browser.', 'Echo back an exact allow-listed origin and send Vary: Origin.', acao.line, `${acao.name}: ${acao.value}`));
  } else if (acao) passed.push({ ruleId: 'hdr-cors', title: 'CORS is not wildcarded' });

  for (const c of get('set-cookie')) {
    const v = c.value.toLowerCase();
    const missing = [!/;\s*secure/.test(v) && 'Secure', !/;\s*httponly/.test(v) && 'HttpOnly', !/;\s*samesite=(lax|strict)/.test(v) && 'SameSite=Lax/Strict'].filter(Boolean);
    if (missing.length) f.push(mk('hdr-cookie', 'warning', `Cookie missing ${missing.join(', ')}`, 'Cookies without these flags can be stolen by scripts, sent over http, or abused cross-site.', 'Set Secure; HttpOnly; SameSite=Lax (or Strict) on session cookies.', c.line, `set-cookie: ${maskCookie(c.value)}`));
  }
  for (const n of ['x-powered-by', 'server']) {
    const h = one(n);
    if (h && /\d/.test(h.value)) f.push(mk('hdr-disclosure', 'warning', `${h.name} reveals software version`, 'Version banners help attackers pick known exploits.', `Remove or genericise the ${h.name} header.`, h.line, `${h.name}: ${h.value}`));
  }
  return { findings: f, passed, kind: 'headers' };
}

function auditVercel(json: unknown): ConfigAudit {
  const hs: H[] = [];
  const rules = (json as { headers?: { source?: string; headers?: { key: string; value: string }[] }[] }).headers ?? [];
  let i = 1;
  for (const r of rules) for (const h of r.headers ?? []) hs.push({ name: String(h.key).toLowerCase(), value: String(h.value), line: i++ });
  const a = auditHeaders(hs);
  return { ...a, kind: 'vercel' };
}

function auditToml(text: string): ConfigAudit {
  const f: Finding[] = [];
  const passed: PassedCheck[] = [];
  const lines = text.split('\n');
  const find = (re: RegExp) => {
    for (let i = 0; i < lines.length; i++) {
      const m = re.exec(lines[i]);
      if (m) return { line: i + 1, m, text: lines[i].trim() };
    }
    return null;
  };
  const site = find(/^\s*site_url\s*=\s*"([^"]*)"/);
  if (site && /localhost|127\.0\.0\.1/.test(site.m[1])) f.push(mk('cfg-site-url', 'warning', 'site_url points at localhost', 'Auth emails and OAuth will redirect to localhost in production.', 'Set site_url to the production URL in the hosted project settings.', site.line, site.text));
  else if (site) passed.push({ ruleId: 'cfg-site-url', title: 'site_url is not localhost' });
  const redir = find(/^\s*additional_redirect_urls\s*=\s*\[(.*)\]/);
  if (redir && /\*/.test(redir.m[1])) f.push(mk('cfg-redirect-wild', 'critical', 'Wildcard in additional_redirect_urls', 'Wildcard redirect URLs allow token theft via attacker-controlled subpaths or subdomains.', 'List exact redirect URLs only.', redir.line, redir.text));
  else if (redir && /http:\/\/(?!localhost|127\.0\.0\.1)/.test(redir.m[1])) f.push(mk('cfg-redirect-http', 'warning', 'Non-HTTPS redirect URL allowed', 'http redirects can leak auth codes.', 'Use https URLs only (localhost excepted in dev).', redir.line, redir.text));
  else if (redir) passed.push({ ruleId: 'cfg-redirect', title: 'Redirect allow-list has no wildcards' });
  const conf = find(/^\s*enable_confirmations\s*=\s*false/);
  if (conf) f.push(mk('cfg-confirm', 'warning', 'Email confirmations disabled', 'Anyone can register with an email they do not own.', 'Set enable_confirmations = true.', conf.line, conf.text));
  const jwt = find(/^\s*jwt_expiry\s*=\s*(\d+)/);
  if (jwt && Number(jwt.m[1]) > 3600) f.push(mk('cfg-jwt', 'warning', 'jwt_expiry above 1 hour', 'Long-lived access tokens extend the damage window after theft.', 'Use 3600 seconds or less.', jwt.line, jwt.text));
  const pw = find(/^\s*minimum_password_length\s*=\s*(\d+)/);
  if (pw && Number(pw.m[1]) < 8) f.push(mk('cfg-password', 'warning', 'Minimum password length below 8', 'Short passwords are cheap to brute-force.', 'Set minimum_password_length = 8 or more.', pw.line, pw.text));
  const pub = find(/^\s*public\s*=\s*true/);
  if (pub) f.push(mk('cfg-bucket-public', 'warning', 'Storage bucket marked public', 'Public buckets are readable by anyone with the URL.', 'Set public = false and use signed URLs.', pub.line, pub.text));
  return { findings: f, passed, kind: 'supabase-toml' };
}

export function auditConfig(input: string): ConfigAudit {
  const text = input.replace(/\r\n/g, '\n').trim();
  if (!text) return { findings: [], passed: [], kind: 'none' };
  if (text.startsWith('{')) {
    try {
      return auditVercel(JSON.parse(text));
    } catch {
      /* fall through to header parsing */
    }
  }
  if (/^\s*\[(auth|storage|api)[.\]]/m.test(text) || /^\s*site_url\s*=/m.test(text)) return auditToml(text);
  const hs: H[] = [];
  text.split('\n').forEach((raw, i) => {
    const m = /^\s*([A-Za-z][\w-]*)\s*:\s*(.+?)\s*$/.exec(raw);
    if (m) hs.push({ name: m[1].toLowerCase(), value: m[2], line: i + 1 });
  });
  if (hs.length === 0) return { findings: [], passed: [], kind: 'none' };
  return auditHeaders(hs);
}
