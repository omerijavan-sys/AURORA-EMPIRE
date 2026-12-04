/**
 * AURORA SENTINEL — client-side static analysis.
 * Runs entirely in the browser. Never logs, stores or returns a full secret:
 * every piece of evidence is masked before it leaves this module.
 */

export type Severity = 'critical' | 'warning';
export type Category = 'Secrets' | 'Code' | 'Supabase' | 'Config';

export interface Finding {
  id: string;
  ruleId: string;
  category: Category;
  severity: Severity;
  title: string;
  /** 1-based line in the pasted input, or 0 when the finding is about something missing. */
  line: number;
  /** The offending line with secrets masked and length-capped. */
  evidence: string;
  why: string;
  fix: string;
}

export interface PassedCheck {
  ruleId: string;
  title: string;
}

export interface ScanResult {
  findings: Finding[];
  passed: PassedCheck[];
  lines: number;
}

interface Span {
  start: number;
  end: number;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/** Shannon entropy in bits per character. */
export function entropy(s: string): number {
  if (!s) return 0;
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Keeps a short, non-identifying prefix, hides the rest, shows the length. */
export function maskSecret(s: string): string {
  const keep = Math.max(0, Math.min(6, Math.floor(s.length / 6)));
  return `${s.slice(0, keep)}••••••••(${s.length})`;
}

const PLACEHOLDER =
  /^(your[_-]|my[_-]|xxx|changeme|change[_-]me|example|dummy|placeholder|sample|todo|<|\$\{|\{\{|process\.env|import\.meta|env\.|os\.environ|\[?your)|(?:^|[_-])your[_-]|[_-]here$|goes[_-]here|x{5,}|\.{3}|•|\*{3,}|<[^>]+>|insert[_-]|replace[_-]/i;

export function isPlaceholder(v: string): boolean {
  return PLACEHOLDER.test(v.trim());
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const json = atob(b64);
    const obj = JSON.parse(json) as unknown;
    return typeof obj === 'object' && obj !== null ? (obj as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function lineOf(starts: number[], index: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

// ---------------------------------------------------------------------------
// rule metadata
// ---------------------------------------------------------------------------

interface Meta {
  ruleId: string;
  category: Category;
  severity: Severity;
  title: string;
  why: string;
  fix: string;
}

const M = {
  jwtService: <Meta>{
    ruleId: 'supabase-service-role',
    category: 'Secrets',
    severity: 'critical',
    title: 'Supabase service_role key in source',
    why: 'The service_role key bypasses Row Level Security. Anyone who gets it can read, change and delete every row in your database.',
    fix: 'Rotate the key in Supabase (Settings → API) now. Keep it only in server-side env vars (Vercel server env / Edge Functions) and never import it in browser code. Use the anon key + RLS in the client.',
  },
  stripe: <Meta>{
    ruleId: 'stripe-live-secret',
    category: 'Secrets',
    severity: 'critical',
    title: 'Stripe live secret key',
    why: 'A live Stripe secret key can create charges, refunds and payouts and read customer data.',
    fix: 'Roll the key in the Stripe dashboard, load it from a server-only env var (STRIPE_SECRET_KEY) and call Stripe only from server functions. The browser may only hold the publishable key (pk_live_…).',
  },
  paystack: <Meta>{
    ruleId: 'paystack-live-secret',
    category: 'Secrets',
    severity: 'critical',
    title: 'Paystack live secret key',
    why: 'A live Paystack secret key can initiate transfers, refunds and read every transaction.',
    fix: 'Regenerate the key in the Paystack dashboard, keep it in a server-only env var, and verify transactions server-side. Only the public key (pk_live_…) belongs in the client.',
  },
  testKey: <Meta>{
    ruleId: 'payment-test-secret',
    category: 'Secrets',
    severity: 'warning',
    title: 'Test-mode secret key in source',
    why: 'Test keys are lower risk, but committing them trains the habit and leaks account details.',
    fix: 'Move it to an env var (.env.local, git-ignored) and rotate it if the repo is public.',
  },
  whsec: <Meta>{
    ruleId: 'stripe-webhook-secret',
    category: 'Secrets',
    severity: 'critical',
    title: 'Stripe webhook signing secret',
    why: 'With this secret an attacker can forge webhook events and trigger fulfilment without paying.',
    fix: 'Roll the endpoint secret in Stripe and load it from a server-only env var. Always verify the Stripe-Signature header.',
  },
  daraja: <Meta>{
    ruleId: 'daraja-credential',
    category: 'Secrets',
    severity: 'critical',
    title: 'Safaricom Daraja secret / passkey',
    why: 'Daraja consumer secrets, passkeys and initiator passwords let an attacker request STK pushes and, with initiator credentials, move money.',
    fix: 'Regenerate the credentials on the Daraja portal, store them in server-only env vars, and call Daraja only from server code. Verify callbacks with a secret path token and an IP allow-list.',
  },
  darajaKey: <Meta>{
    ruleId: 'daraja-consumer-key',
    category: 'Secrets',
    severity: 'warning',
    title: 'Daraja consumer key hard-coded',
    why: 'The consumer key is half of the OAuth credential pair; it should not live in source.',
    fix: 'Move it to a server-only env var next to the consumer secret.',
  },
  basicAuth: <Meta>{
    ruleId: 'hardcoded-basic-auth',
    category: 'Secrets',
    severity: 'critical',
    title: 'Hard-coded Basic auth credentials',
    why: 'A base64 key:secret pair (typical for Daraja OAuth) is a plain-text credential.',
    fix: 'Build the Authorization header at runtime from server-only env vars and rotate the exposed credentials.',
  },
  aws: <Meta>{
    ruleId: 'aws-access-key',
    category: 'Secrets',
    severity: 'critical',
    title: 'AWS access key ID',
    why: 'AWS keys give programmatic access to your cloud account; bots scan public repos for them within minutes.',
    fix: 'Deactivate and rotate the key in IAM, then use a role or a server-side secret store.',
  },
  github: <Meta>{
    ruleId: 'github-token',
    category: 'Secrets',
    severity: 'critical',
    title: 'GitHub personal access token',
    why: 'A GitHub token can read private repos and push code depending on its scopes.',
    fix: 'Revoke it in GitHub → Settings → Developer settings and issue a fine-grained token stored as a secret.',
  },
  google: <Meta>{
    ruleId: 'google-api-key',
    category: 'Secrets',
    severity: 'warning',
    title: 'Google API key',
    why: 'Google API keys are often meant for browsers, but unrestricted keys can be abused for billing.',
    fix: 'Restrict the key by HTTP referrer and by API in Google Cloud Console, or move it server-side.',
  },
  slack: <Meta>{
    ruleId: 'slack-token',
    category: 'Secrets',
    severity: 'critical',
    title: 'Slack token',
    why: 'Slack tokens can read messages and post as your app or user.',
    fix: 'Revoke and reissue the token, and keep it in a server-only secret.',
  },
  ai: <Meta>{
    ruleId: 'ai-api-key',
    category: 'Secrets',
    severity: 'critical',
    title: 'AI provider API key (Anthropic / OpenAI)',
    why: 'Exposed AI keys are drained quickly and can leak your prompts and data.',
    fix: 'Revoke the key in the provider console, proxy requests through a server function, and keep the key in server-only env vars.',
  },
  pem: <Meta>{
    ruleId: 'private-key-block',
    category: 'Secrets',
    severity: 'critical',
    title: 'Private key block',
    why: 'A private key in source lets anyone impersonate your server or sign tokens.',
    fix: 'Generate a new key pair, revoke the old one, and mount keys through a secret manager, not the repo.',
  },
  dbUrl: <Meta>{
    ruleId: 'db-connection-string',
    category: 'Secrets',
    severity: 'critical',
    title: 'Database URL with embedded password',
    why: 'A connection string with credentials gives direct database access, bypassing every API check and RLS.',
    fix: 'Reset the database password, store the URL in a server-only env var, and prefer the Supabase pooled connection from server code only.',
  },
  publicEnv: <Meta>{
    ruleId: 'secret-in-public-env',
    category: 'Secrets',
    severity: 'critical',
    title: 'Secret exposed through a public env prefix',
    why: 'Variables starting with VITE_, NEXT_PUBLIC_, REACT_APP_ or EXPO_PUBLIC_ are compiled into the browser bundle. Anyone can read them.',
    fix: 'Rename it without the public prefix, read it only in server code, and rotate the value because it has shipped to browsers.',
  },
  genericSecret: <Meta>{
    ruleId: 'hardcoded-secret',
    category: 'Secrets',
    severity: 'warning',
    title: 'Hard-coded secret-looking value',
    why: 'A high-entropy value assigned to a secret-like name is probably a real credential.',
    fix: 'Replace the literal with process.env.NAME (server) and add the real value in Vercel → Settings → Environment Variables.',
  },
  serviceClient: <Meta>{
    ruleId: 'service-role-in-client',
    category: 'Supabase',
    severity: 'critical',
    title: 'service_role used in browser-side code',
    why: 'This file looks like client code and references the service_role key, so the key will be shipped to every visitor.',
    fix: 'Move privileged calls into a Vercel serverless function or Supabase Edge Function. In the browser use createClient(url, ANON_KEY) and rely on RLS.',
  },
  xss: <Meta>{
    ruleId: 'unguarded-dangerously-set-inner-html',
    category: 'Code',
    severity: 'critical',
    title: 'Unguarded dangerouslySetInnerHTML',
    why: 'Injecting unsanitised HTML lets an attacker run scripts in your users’ sessions (stored or reflected XSS).',
    fix: 'Render text normally, or sanitise first: dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(value) }}. Better: use a markdown renderer that escapes HTML.',
  },
  innerHtml: <Meta>{
    ruleId: 'inner-html-assignment',
    category: 'Code',
    severity: 'warning',
    title: 'Raw HTML assignment (innerHTML / document.write)',
    why: 'Writing strings as HTML bypasses React’s escaping and invites XSS.',
    fix: 'Use textContent, or sanitise with DOMPurify before assigning.',
  },
  evalRule: <Meta>{
    ruleId: 'eval-usage',
    category: 'Code',
    severity: 'critical',
    title: 'eval() / dynamic code execution',
    why: 'eval runs arbitrary strings as code; any user-influenced input becomes remote code execution in the browser or server.',
    fix: 'Remove eval. Parse data with JSON.parse and use explicit lookups instead of building code from strings.',
  },
  newFunction: <Meta>{
    ruleId: 'new-function',
    category: 'Code',
    severity: 'warning',
    title: 'new Function() dynamic code',
    why: 'new Function compiles a string to code, the same risk as eval.',
    fix: 'Replace with a fixed function or a safe expression parser.',
  },
  sqlConcat: <Meta>{
    ruleId: 'sql-string-interpolation',
    category: 'Code',
    severity: 'critical',
    title: 'SQL built with string interpolation',
    why: 'Concatenating input into SQL allows SQL injection.',
    fix: 'Use parameterised queries ($1, $2) or the Supabase query builder (.eq(), .in()); never embed user input in the SQL string.',
  },
  filterInjection: <Meta>{
    ruleId: 'postgrest-filter-injection',
    category: 'Supabase',
    severity: 'warning',
    title: 'PostgREST filter built from interpolated input',
    why: 'Interpolating input into .or() / .filter() lets a user inject extra filter clauses and read rows you did not intend.',
    fix: 'Use .eq()/.ilike() with the value as an argument, or validate and escape the value (reject commas, parentheses and dots) before building the filter.',
  },
  massAssign: <Meta>{
    ruleId: 'mass-assignment',
    category: 'Code',
    severity: 'warning',
    title: 'Unvalidated user object written to the database',
    why: 'Passing a whole request/form object to insert/update lets users set columns they should not (role, is_admin, user_id).',
    fix: 'Validate with a schema (zod) and pick only allowed fields. Set user_id from auth.uid() server-side, and protect sensitive columns with RLS.',
  },
  openRedirect: <Meta>{
    ruleId: 'open-redirect',
    category: 'Code',
    severity: 'warning',
    title: 'Redirect target taken from user input',
    why: 'Unvalidated redirect parameters enable phishing and OAuth token theft.',
    fix: 'Only redirect to relative paths or an exact allow-list of origins, and reject anything else.',
  },
  localStorageToken: <Meta>{
    ruleId: 'token-in-localstorage',
    category: 'Code',
    severity: 'warning',
    title: 'Token or secret stored in localStorage',
    why: 'Any XSS can read localStorage. Long-lived tokens there are easy to steal.',
    fix: 'Prefer httpOnly, Secure, SameSite cookies (Supabase SSR helpers) for session storage.',
  },
  consoleLeak: <Meta>{
    ruleId: 'console-secret-log',
    category: 'Code',
    severity: 'warning',
    title: 'Sensitive value written to the console',
    why: 'Logs end up in browser consoles, log drains and screenshots.',
    fix: 'Remove the log or log only non-sensitive identifiers.',
  },
  http: <Meta>{
    ruleId: 'insecure-http-url',
    category: 'Config',
    severity: 'warning',
    title: 'Plain http:// URL',
    why: 'Traffic over http can be read and altered in transit.',
    fix: 'Use https:// for every non-local URL.',
  },
  blank: <Meta>{
    ruleId: 'target-blank-no-rel',
    category: 'Code',
    severity: 'warning',
    title: 'target="_blank" without rel="noopener noreferrer"',
    why: 'The opened page can access window.opener and redirect your tab (reverse tabnabbing).',
    fix: 'Add rel="noopener noreferrer" to every target="_blank" link.',
  },
  mathRandom: <Meta>{
    ruleId: 'weak-random',
    category: 'Code',
    severity: 'warning',
    title: 'Math.random() used for a security value',
    why: 'Math.random is predictable and unsuitable for tokens, codes and IDs.',
    fix: 'Use crypto.getRandomValues() or crypto.randomUUID().',
  },
  corsWild: <Meta>{
    ruleId: 'cors-wildcard',
    category: 'Config',
    severity: 'warning',
    title: 'CORS allows any origin (*)',
    why: 'A wildcard origin lets any website call this endpoint from a victim’s browser.',
    fix: 'Return an exact allow-list of origins (and Vary: Origin). Never combine a wildcard with credentials.',
  },
  corsCreds: <Meta>{
    ruleId: 'cors-wildcard-credentials',
    category: 'Config',
    severity: 'critical',
    title: 'CORS wildcard combined with credentials',
    why: 'Allowing every origin with credentials lets any site act as the logged-in user.',
    fix: 'Set Access-Control-Allow-Origin to the exact origin and keep credentials only for trusted origins.',
  },
  redirectLocal: <Meta>{
    ruleId: 'auth-redirect-localhost',
    category: 'Supabase',
    severity: 'warning',
    title: 'Auth redirect hard-coded to localhost',
    why: 'A localhost redirect in production code breaks sign-in and trains developers to allow-list localhost in prod.',
    fix: 'Use window.location.origin (validated) or an env var for the site URL, and keep only exact production URLs in the Supabase redirect allow-list.',
  },
  getSession: <Meta>{
    ruleId: 'server-getsession',
    category: 'Supabase',
    severity: 'warning',
    title: 'Server code trusts getSession()',
    why: 'getSession() reads the cookie without re-validating it with Supabase Auth, so it can be forged on the server.',
    fix: 'Use supabase.auth.getUser() for authorization decisions in server code and middleware.',
  },
  rlsOff: <Meta>{
    ruleId: 'sql-disable-rls',
    category: 'Supabase',
    severity: 'critical',
    title: 'Row Level Security disabled on a table',
    why: 'With RLS off, the anon key can read and write the whole table through the public API.',
    fix: 'alter table <table> enable row level security; then add explicit policies scoped to auth.uid().',
  },
  noRls: <Meta>{
    ruleId: 'sql-table-without-rls',
    category: 'Supabase',
    severity: 'warning',
    title: 'Table created without enabling RLS',
    why: 'Tables in the public schema are exposed through the Data API. Without RLS they are open to the anon key.',
    fix: 'Add: alter table <table> enable row level security; and policies for each operation.',
  },
  policyTrue: <Meta>{
    ruleId: 'sql-policy-true',
    category: 'Supabase',
    severity: 'warning',
    title: 'RLS policy with using (true) / with check (true)',
    why: 'A policy that always passes is the same as no protection for that operation.',
    fix: 'Scope the policy: using (auth.uid() = user_id) / with check (auth.uid() = user_id), and restrict it to the authenticated role.',
  },
  policyTrueWrite: <Meta>{
    ruleId: 'sql-policy-true-write',
    category: 'Supabase',
    severity: 'critical',
    title: 'Open write policy for anon/public (true)',
    why: 'Anyone with the public anon key can insert, update or delete rows through this policy.',
    fix: 'Restrict to "to authenticated" and check ownership: with check (auth.uid() = user_id).',
  },
  grantAll: <Meta>{
    ruleId: 'sql-grant-anon',
    category: 'Supabase',
    severity: 'critical',
    title: 'GRANT ALL to anon/public',
    why: 'Granting all privileges to anon exposes every operation to unauthenticated users.',
    fix: 'Revoke the grant and give anon only the minimum (usually nothing) while policies enforce access.',
  },
  definer: <Meta>{
    ruleId: 'sql-security-definer',
    category: 'Supabase',
    severity: 'warning',
    title: 'SECURITY DEFINER function without a fixed search_path',
    why: 'Definer functions run with the owner’s rights; a mutable search_path allows privilege escalation.',
    fix: 'Add: set search_path = public, pg_temp (or an empty search path with schema-qualified names) and revoke execute from anon where not needed.',
  },
  bucketPublic: <Meta>{
    ruleId: 'storage-public-bucket',
    category: 'Supabase',
    severity: 'warning',
    title: 'Public storage bucket',
    why: 'Files in a public bucket are readable by anyone with the URL.',
    fix: 'Keep user uploads private and serve them via signed URLs. Make a bucket public only for truly public assets.',
  },
};

// ---------------------------------------------------------------------------
// the scanner
// ---------------------------------------------------------------------------

interface Hit {
  meta: Meta;
  index: number;
  /** secret substring spans (absolute offsets) to mask in the evidence */
  secrets?: Span[];
}

const ASSIGN = /(?:^|[\s,{(;])((?:export\s+)?[A-Za-z_$][\w.$-]*)\s*[:=]\s*(['"`])([^'"`\n]{8,}?)\2/g;
const ENV_LINE = /^[ \t]*(?:export[ \t]+)?([A-Z][A-Z0-9_]*)[ \t]*=[ \t]*(?!['"`])([^\s#'"`][^\s#]*)/gm;

const SECRETISH = /(secret|passkey|password|passwd|token|api[_-]?key|apikey|private[_-]?key|credential|service[_-]?role|signing)/i;
const DARAJA_CTX = /(daraja|mpesa|m_pesa|safaricom|consumer)/i;

const RULE_GROUPS: { id: string; title: string; metas: Meta[] }[] = [
  { id: 'supabase-key', title: 'No Supabase service_role key found', metas: [M.jwtService, M.serviceClient] },
  { id: 'payments', title: 'No live Stripe / Paystack / Daraja secrets found', metas: [M.stripe, M.paystack, M.whsec, M.daraja, M.basicAuth] },
  { id: 'cloud', title: 'No cloud, AI or Git provider tokens found', metas: [M.aws, M.github, M.slack, M.ai, M.pem, M.dbUrl] },
  { id: 'public-env', title: 'No secrets behind public env prefixes (VITE_/NEXT_PUBLIC_)', metas: [M.publicEnv] },
  { id: 'xss', title: 'No unguarded dangerouslySetInnerHTML / raw HTML sinks', metas: [M.xss, M.innerHtml, M.evalRule, M.newFunction] },
  { id: 'injection', title: 'No SQL / PostgREST filter interpolation or mass assignment', metas: [M.sqlConcat, M.filterInjection, M.massAssign] },
  { id: 'rls-sql', title: 'No unsafe RLS, GRANT or SECURITY DEFINER SQL', metas: [M.rlsOff, M.noRls, M.policyTrue, M.policyTrueWrite, M.grantAll, M.definer] },
  { id: 'storage', title: 'No public storage buckets', metas: [M.bucketPublic] },
  { id: 'redirects-auth', title: 'No risky redirects or session handling', metas: [M.openRedirect, M.redirectLocal, M.getSession, M.localStorageToken] },
  { id: 'cors', title: 'CORS is not wildcarded', metas: [M.corsWild, M.corsCreds] },
  { id: 'hygiene', title: 'No insecure URLs, weak randomness or secret logging', metas: [M.http, M.mathRandom, M.consoleLeak, M.blank] },
];

export function scanCode(input: string): ScanResult {
  const text = input.replace(/\r\n/g, '\n');
  if (!text.trim()) return { findings: [], passed: [], lines: 0 };
  const starts = lineStarts(text);
  const lines = text.split('\n');
  const hits: Hit[] = [];
  const add = (meta: Meta, index: number, secrets?: Span[]) => hits.push({ meta, index, secrets });

  const looksClient =
    /from\s+['"]react['"]|['"]use client['"]|import\.meta\.env|\bwindow\.|\bdocument\.|createRoot|ReactDOM|\bNEXT_PUBLIC_/.test(text);
  const looksServer = /['"]use server['"]|NextRequest|NextResponse|cookies\(\)|middleware|req\.(headers|cookies)|export\s+async\s+function\s+(GET|POST)/.test(text);

  // --- JWTs (service_role vs anon) ------------------------------------------
  let serviceRoleSeen = false;
  for (const m of text.matchAll(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g)) {
    const payload = decodeJwtPayload(m[0]);
    if (payload?.role === 'service_role') {
      serviceRoleSeen = true;
      add(M.jwtService, m.index ?? 0, [{ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }]);
    }
  }

  // --- provider token formats -----------------------------------------------
  const tokenRules: [RegExp, (m: RegExpMatchArray) => Meta | null, number?][] = [
    [/\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/g, (m) => (/^sk_live_[a-f0-9]{40}$/.test(m[0]) ? M.paystack : M.stripe)],
    [/\bsk_test_[0-9A-Za-z]{20,}\b/g, () => M.testKey],
    [/\bwhsec_[A-Za-z0-9]{24,}\b/g, () => M.whsec],
    [/\bAKIA[0-9A-Z]{16}\b/g, () => M.aws],
    [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, () => M.github],
    [/\bAIza[0-9A-Za-z_-]{35}\b/g, () => M.google],
    [/\bxox[baprs]-[A-Za-z0-9-]{10,}/g, () => M.slack],
    [/\bsk-ant-[A-Za-z0-9_-]{20,}/g, () => M.ai],
    [/\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/g, (m) => (m[0].startsWith('sk-ant-') ? null : M.ai)],
  ];
  for (const [re, pick] of tokenRules) {
    for (const m of text.matchAll(re)) {
      const meta = pick(m);
      if (!meta || isPlaceholder(m[0])) continue;
      const s = m.index ?? 0;
      add(meta, s, [{ start: s, end: s + m[0].length }]);
    }
  }
  for (const m of text.matchAll(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g)) add(M.pem, m.index ?? 0);
  for (const m of text.matchAll(/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/([^\s:@/'"`]+):([^\s@'"`]{4,})@([^\s/'"`:]+)/g)) {
    const host = m[3];
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(host) || isPlaceholder(m[2]) || /^\[?.*password.*\]?$/i.test(m[2])) continue;
    const pwStart = (m.index ?? 0) + m[0].indexOf(`:${m[2]}@`) + 1;
    add(M.dbUrl, m.index ?? 0, [{ start: pwStart, end: pwStart + m[2].length }]);
  }
  for (const m of text.matchAll(/Basic\s+([A-Za-z0-9+/=]{24,})/g)) {
    let decoded = '';
    try {
      decoded = atob(m[1]);
    } catch {
      continue;
    }
    if (/^[\w-]{16,}:[\w-]{16,}$/.test(decoded)) {
      const s = (m.index ?? 0) + m[0].indexOf(m[1]);
      add(M.basicAuth, m.index ?? 0, [{ start: s, end: s + m[1].length }]);
    }
  }

  // --- assignments (Daraja context, public env, generic secrets) -------------
  const assignments: { name: string; value: string; index: number; vStart: number }[] = [];
  for (const m of text.matchAll(ASSIGN)) {
    const name = m[1].replace(/^export\s+/, '');
    const vStart = (m.index ?? 0) + m[0].lastIndexOf(m[3]);
    assignments.push({ name, value: m[3], index: m.index ?? 0, vStart });
  }
  for (const m of text.matchAll(ENV_LINE)) {
    const vStart = (m.index ?? 0) + m[0].lastIndexOf(m[2]);
    assignments.push({ name: m[1], value: m[2], index: m.index ?? 0, vStart });
  }
  const seenAssign = new Set<number>();
  for (const a of assignments) {
    if (seenAssign.has(a.vStart)) continue;
    seenAssign.add(a.vStart);
    const span: Span[] = [{ start: a.vStart, end: a.vStart + a.value.length }];
    const ph = isPlaceholder(a.value);

    if (/^(VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC|PUBLIC)_/i.test(a.name) && /(secret|service[_-]?role|private|password|passkey)/i.test(a.name) && !ph) {
      add(M.publicEnv, a.index, span);
      continue;
    }
    if (ph) continue;
    const lname = a.name.toLowerCase();
    if (DARAJA_CTX.test(lname) && /(secret|passkey|password)/.test(lname) && a.value.length >= 12) {
      add(M.daraja, a.index, span);
      continue;
    }
    if (DARAJA_CTX.test(lname) && /key/.test(lname) && a.value.length >= 16 && entropy(a.value) >= 3.2) {
      add(M.darajaKey, a.index, span);
      continue;
    }
    if (/^initiator[_-]?(password|pass)$/.test(lname) && a.value.length >= 6) {
      add(M.daraja, a.index, span);
      continue;
    }
    if (
      SECRETISH.test(lname) &&
      !/^(typeof|type|name|label|placeholder|title|description|text)/.test(lname) &&
      a.value.length >= 20 &&
      !/\s/.test(a.value) &&
      !/^https?:/.test(a.value) &&
      entropy(a.value) >= 3.3 &&
      !hits.some((h) => h.secrets?.some((s) => s.start <= a.vStart && s.end >= a.vStart))
    ) {
      add(M.genericSecret, a.index, span);
    }
  }
  // process.env.VITE_… / import.meta.env.VITE_… references to secret-named public vars
  for (const m of text.matchAll(/\b(?:import\.meta\.env|process\.env)\.((?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|PASSKEY)[A-Z0-9_]*)/g)) {
    add(M.publicEnv, m.index ?? 0);
  }

  // --- service_role used in client-looking code --------------------------------
  const serviceRef = /service[_-]?role/i.test(text);
  if ((serviceRoleSeen || serviceRef) && looksClient && !looksServer) {
    const m = /service[_-]?role/i.exec(text);
    add(M.serviceClient, m?.index ?? 0);
  }

  // --- XSS / code execution ------------------------------------------------------
  for (const m of text.matchAll(/dangerouslySetInnerHTML\s*=\s*\{\{\s*__html\s*:\s*([\s\S]*?)\}\}/g)) {
    const expr = m[1].trim();
    const guarded = /(sanitize|DOMPurify|xss\(|escapeHtml|purify)/i.test(expr);
    const literal = /^(['"][^'"]*['"]|`[^`$]*`)$/.test(expr);
    if (!guarded && !literal) add(M.xss, m.index ?? 0);
  }
  for (const m of text.matchAll(/\.(?:innerHTML|outerHTML)\s*\+?=(?!=)\s*(?!['"`][^'"`$]*['"`]\s*;?\s*$)[^\n]+|insertAdjacentHTML\s*\(|document\.write(?:ln)?\s*\(/gm)) {
    add(M.innerHtml, m.index ?? 0);
  }
  for (const m of text.matchAll(/(?<![\w.])eval\s*\(\s*(?!['"`][^'"`$]*['"`]\s*\))/g)) add(M.evalRule, m.index ?? 0);
  for (const m of text.matchAll(/new\s+Function\s*\(/g)) add(M.newFunction, m.index ?? 0);

  // --- injection / input handling --------------------------------------------------
  const sqlWords = '(?:SELECT\\b[^`\'"]*\\bFROM|INSERT\\s+INTO|UPDATE\\s+[\\w."]+\\s+SET|DELETE\\s+FROM)';
  for (const m of text.matchAll(new RegExp('`[^`]*\\b' + sqlWords + '[^`]*\\$\\{', 'gi'))) add(M.sqlConcat, m.index ?? 0);
  for (const m of text.matchAll(new RegExp('([\'"])[^\'"\\n]*\\b' + sqlWords + '[^\'"\\n]*\\1\\s*\\+\\s*[\\w.(]', 'gi'))) add(M.sqlConcat, m.index ?? 0);
  for (const m of text.matchAll(/\.(?:or|filter|ilike|like|not)\s*\(\s*`[^`]*\$\{/g)) add(M.filterInjection, m.index ?? 0);
  for (const m of text.matchAll(/\.(?:insert|update|upsert)\s*\(\s*(?:\[\s*)?(?:Object\.fromEntries\(|req\.body\b|request\.body\b|body\b(?!\.)|formData\b|values\b|input\b|\.\.\.(?:body|values|input|formData))/g)) {
    add(M.massAssign, m.index ?? 0);
  }
  for (const m of text.matchAll(/(?:window\.)?location(?:\.href)?\s*=\s*[^;\n]*(?:searchParams|location\.search|req\.query|query\.|params\.|[?&](?:next|redirect|returnTo|return_to|url)=)/gi)) add(M.openRedirect, m.index ?? 0);
  for (const m of text.matchAll(/(?:redirect|router\.(?:push|replace)|navigate)\s*\(\s*(?:searchParams\.get|req\.query|params\.)[^)]*\)/g)) add(M.openRedirect, m.index ?? 0);
  for (const m of text.matchAll(/localStorage\.setItem\(\s*['"`][^'"`]*(?:token|jwt|session|secret|api[_-]?key)[^'"`]*['"`]/gi)) add(M.localStorageToken, m.index ?? 0);
  for (const m of text.matchAll(/console\.(?:log|info|debug)\([^)\n]*(?:token|secret|password|api[_-]?key|session|jwt|service[_-]?role)/gi)) add(M.consoleLeak, m.index ?? 0);
  for (const m of text.matchAll(/['"`]http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|www\.w3\.org)[^'"`\s]+/g)) add(M.http, m.index ?? 0);
  for (const m of text.matchAll(/target\s*=\s*["']_blank["'](?![^>]*\brel\s*=\s*["'][^"']*noopener)/g)) {
    const after = text.slice(m.index ?? 0, (m.index ?? 0) + 160);
    if (!/rel\s*=\s*["'{][^>]*noopener/.test(after.split('>')[0])) add(M.blank, m.index ?? 0);
  }
  for (const m of text.matchAll(/Math\.random\(\)[^;\n]*(?:token|secret|password|otp|nonce|session|key)|\b(?:token|secret|password|otp|nonce|sessionId|apiKey)\w*\s*=\s*[^;\n]*Math\.random\(\)/gi)) add(M.mathRandom, m.index ?? 0);

  // --- CORS -------------------------------------------------------------------------
  const corsWild =
    /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"`]?\*|\borigin\s*:\s*['"`]\*['"`]|\bcors\(\s*\)|allowedOrigins?\s*[:=]\s*\[\s*['"`]\*['"`]/gi;
  const credentials = /Access-Control-Allow-Credentials['"]?\s*[:,]\s*['"`]?true|credentials\s*:\s*true/i.test(text);
  for (const m of text.matchAll(corsWild)) add(credentials ? M.corsCreds : M.corsWild, m.index ?? 0);

  // --- Supabase auth specifics ------------------------------------------------------
  for (const m of text.matchAll(/(?:redirectTo|emailRedirectTo|redirectUrl|site_url)\s*[:=]\s*['"`]http:\/\/(?:localhost|127\.0\.0\.1)[^'"`]*['"`]/g)) add(M.redirectLocal, m.index ?? 0);
  if (looksServer) {
    for (const m of text.matchAll(/auth\.getSession\s*\(/g)) add(M.getSession, m.index ?? 0);
  }

  // --- Supabase SQL ------------------------------------------------------------------
  for (const m of text.matchAll(/alter\s+table\s+[\w."]+\s+disable\s+row\s+level\s+security/gi)) add(M.rlsOff, m.index ?? 0);
  for (const m of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?((?:public\.)?"?\w+"?)/gi)) {
    const bare = m[1].replace(/^public\./i, '').replace(/"/g, '');
    const re = new RegExp(`alter\\s+table\\s+(?:only\\s+)?(?:public\\.)?"?${bare}"?\\s+enable\\s+row\\s+level\\s+security`, 'i');
    if (!re.test(text) && !/^(auth|storage|extensions)\./i.test(m[1])) add(M.noRls, m.index ?? 0);
  }
  for (const m of text.matchAll(/create\s+policy[\s\S]*?;/gi)) {
    const st = m[0];
    if (/(?:using|with\s+check)\s*\(\s*true\s*\)/i.test(st)) {
      const writes = /for\s+(insert|update|delete|all)\b/i.test(st) || !/for\s+select\b/i.test(st);
      const open = /\bto\s+(anon|public)\b/i.test(st) || !/\bto\s+\w+/i.test(st);
      add(writes && open ? M.policyTrueWrite : M.policyTrue, m.index ?? 0);
    }
  }
  for (const m of text.matchAll(/grant\s+all\b[^;]*?\bto\s+[^;]*\b(anon|public)\b/gi)) add(M.grantAll, m.index ?? 0);
  for (const m of text.matchAll(/security\s+definer/gi)) {
    const around = text.slice(Math.max(0, (m.index ?? 0) - 300), (m.index ?? 0) + 500);
    if (!/set\s+search_path/i.test(around)) add(M.definer, m.index ?? 0);
  }
  for (const m of text.matchAll(/insert\s+into\s+storage\.buckets[^;]*;/gi)) {
    if (/\btrue\b/i.test(m[0])) add(M.bucketPublic, m.index ?? 0);
  }
  for (const m of text.matchAll(/(?:createBucket|updateBucket)\s*\([^)]*public\s*:\s*true/g)) add(M.bucketPublic, m.index ?? 0);

  // ----- build findings (dedupe by rule+line, mask evidence) -----------------------
  const allSecrets: Span[] = hits.flatMap((h) => h.secrets ?? []);
  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const h of hits) {
    const line = lineOf(starts, h.index);
    const key = `${h.meta.ruleId}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push({
      id: key,
      ruleId: h.meta.ruleId,
      category: h.meta.category,
      severity: h.meta.severity,
      title: h.meta.title,
      line,
      evidence: maskedLine(lines[line - 1] ?? '', starts[line - 1], allSecrets),
      why: h.meta.why,
      fix: h.meta.fix,
    });
  }
  findings.sort((a, b) => (a.severity === b.severity ? a.line - b.line : a.severity === 'critical' ? -1 : 1));

  const firedRules = new Set(findings.map((f) => f.ruleId));
  const passed: PassedCheck[] = RULE_GROUPS.filter((g) => !g.metas.some((m) => firedRules.has(m.ruleId))).map((g) => ({
    ruleId: g.id,
    title: g.title,
  }));

  return { findings, passed, lines: lines.length };
}

/** Replace every secret span on the line with a mask, then trim to a display length. */
function maskedLine(line: string, lineStart: number, spans: Span[]): string {
  const local = spans
    .map((s) => ({ start: s.start - lineStart, end: s.end - lineStart }))
    .filter((s) => s.end > 0 && s.start < line.length)
    .map((s) => ({ start: Math.max(0, s.start), end: Math.min(line.length, s.end) }))
    .sort((a, b) => b.start - a.start);
  let out = line;
  for (const s of local) out = out.slice(0, s.start) + maskSecret(line.slice(s.start, s.end)) + out.slice(s.end);
  out = out.trim();
  return out.length > 160 ? `${out.slice(0, 157)}…` : out;
}
