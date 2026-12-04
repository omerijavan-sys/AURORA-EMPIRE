import assert from 'node:assert/strict';
import { scanCode, maskSecret } from '../src/utils/secretScanner';
import { auditConfig } from '../src/utils/headerAudit';
import { buildReport } from '../src/utils/score';
import { buildRemediationPrompt } from '../src/utils/prompt';

// Build fake-but-realistic secrets at runtime so this file itself holds no scannable literal.
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (role: string) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'supabase', ref: 'abcdefghijklmnop', role, iat: 1, exp: 2 })}.${'x'.repeat(8)}signature1234567890`;
const stripe = 'sk_live_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3';
const paystack = 'sk_live_' + 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const daraja = 'q9Zk' + 'X3vLm2PaR8tYb7NcW5eHjU1sD6fG0hKiOp4TxBzVn8QwErTy';

const code = `
import { createClient } from '@supabase/supabase-js';
const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, '${jwt('service_role')}');
const anon = createClient('https://x.supabase.co', '${jwt('anon')}');
const STRIPE = '${stripe}';
const PAYSTACK_KEY = '${paystack}';
const mpesa = { consumerKey: '${daraja}', consumerSecret: '${daraja.split('').reverse().join('')}', passkey: 'bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919' };
VITE_STRIPE_SECRET_KEY=${stripe}
export const C = ({ html }) => <div dangerouslySetInnerHTML={{ __html: html }} />;
export const Safe = ({ html }) => <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
supabase.from('t').select().or(\`name.eq.\${q}\`);
db.query(\`SELECT * FROM users WHERE id = \${id}\`);
await supabase.from('profiles').insert(req.body);
eval(userInput);
<a href="x" target="_blank">x</a>
`;
const r = scanCode(code);
const ids = new Set(r.findings.map((f) => f.ruleId));
for (const want of ['supabase-service-role', 'stripe-live-secret', 'paystack-live-secret', 'daraja-credential', 'daraja-consumer-key', 'secret-in-public-env', 'unguarded-dangerously-set-inner-html', 'postgrest-filter-injection', 'sql-string-interpolation', 'mass-assignment', 'eval-usage', 'target-blank-no-rel', 'service-role-in-client']) {
  assert.ok(ids.has(want), `missing rule ${want}; got ${[...ids].join(', ')}`);
}
// exactly one unguarded dangerouslySetInnerHTML (the sanitized one passes)
assert.equal(r.findings.filter((f) => f.ruleId === 'unguarded-dangerously-set-inner-html').length, 1);
// anon JWT must NOT be flagged as service_role
assert.equal(r.findings.filter((f) => f.ruleId === 'supabase-service-role').length, 1);

// never leak full secrets anywhere
const rep = buildReport(r, { findings: [], passed: [] }, {});
const prompt = buildRemediationPrompt(rep, r.findings, []);
const blob = JSON.stringify(r) + prompt;
for (const secret of [stripe, paystack, daraja, daraja.split('').reverse().join(''), jwt('service_role'), 'bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919']) {
  assert.ok(!blob.includes(secret), 'full secret leaked into output');
  assert.ok(!blob.includes(secret.slice(0, 30)) || secret.length < 30, 'secret body leaked');
}
assert.match(maskSecret(stripe), /\(\d+\)$/);

// clean code => passes
const clean = scanCode(`const url = import.meta.env.VITE_SUPABASE_URL;\nconst anon = import.meta.env.VITE_SUPABASE_ANON_KEY;\nexport const A = ({t}) => <p>{t}</p>;`);
assert.equal(clean.findings.length, 0, JSON.stringify(clean.findings));
assert.ok(clean.passed.length >= 8);

// placeholders are ignored
assert.equal(scanCode(`STRIPE_SECRET_KEY=sk_live_your_key_here\nconst token = "YOUR_API_TOKEN_GOES_HERE_1234";`).findings.length, 0);

// SQL
const sql = scanCode(`create table public.notes (id uuid, user_id uuid);\ncreate policy "all" on public.notes for all to anon using (true) with check (true);\nalter table public.x disable row level security;\ngrant all on public.notes to anon;\ncreate function f() returns void security definer as $$ select 1 $$ language sql;\ninsert into storage.buckets (id, name, public) values ('a','a', true);`);
const sids = new Set(sql.findings.map((f) => f.ruleId));
for (const want of ['sql-table-without-rls', 'sql-policy-true-write', 'sql-disable-rls', 'sql-grant-anon', 'sql-security-definer', 'storage-public-bucket']) assert.ok(sids.has(want), `sql missing ${want}`);
assert.equal(scanCode(`create table public.n (id int);\nalter table public.n enable row level security;\ncreate policy "o" on public.n for select to authenticated using (auth.uid() = user_id);`).findings.length, 0);

// headers
const h = auditConfig(`HTTP/2 200\ncontent-type: text/html\naccess-control-allow-origin: *\nset-cookie: sb-access=abcdef1234567890; Path=/\nserver: nginx/1.18.0`);
const hids = new Set(h.findings.map((f) => f.ruleId));
for (const want of ['hdr-hsts', 'hdr-csp', 'hdr-cors-wild', 'hdr-cookie', 'hdr-disclosure']) assert.ok(hids.has(want), `hdr missing ${want}`);
assert.ok(!JSON.stringify(h).includes('abcdef1234567890'));
const v = auditConfig(JSON.stringify({ headers: [{ source: '/(.*)', headers: [{ key: 'Strict-Transport-Security', value: 'max-age=63072000' }, { key: 'X-Content-Type-Options', value: 'nosniff' }] }] }));
assert.equal(v.kind, 'vercel');
const t = auditConfig(`[auth]\nsite_url = "http://localhost:3000"\nadditional_redirect_urls = ["https://*.example.com"]\nenable_confirmations = false\njwt_expiry = 86400`);
assert.ok(t.findings.length >= 4);

console.log('scanner tests passed:', r.findings.length, 'findings on the vulnerable sample');
