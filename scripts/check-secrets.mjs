#!/usr/bin/env node
/**
 * CI gate: (1) secrets behind public env prefixes, (2) secrets inside BUILT client bundles.
 *   node scripts/check-public-env.mjs [dir ...]      default dirs: .next/static dist build out
 * Exit code 1 on any finding. Prints names/locations, never the secret value.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC = /^(NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_|REACT_APP_|PUBLIC_|GATSBY_|NUXT_PUBLIC_)/;
const NAME_BAD = /(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|PASSKEY|WEBHOOK|SIGNING|ENCRYPTION|DATABASE_URL|POSTGRES|REFRESH|APP_SECRET)/i;
const RULES = [
  ['Secret API key (sk_live/sk_test)', /\bsk_(live|test)_[A-Za-z0-9]{10,}/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['Postgres URL with password', /postgres(?:ql)?:\/\/[^:\s"']+:[^@\s"']+@[^\s"']+/i],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Meta/WhatsApp access token', /\bEAA[A-Za-z0-9]{60,}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
];
let bad = 0;
for (const [k, v] of Object.entries(process.env)) {
  if (PUBLIC.test(k) && v && NAME_BAD.test(k)) { console.error(`✗ env ${k}: secret-like name behind a public prefix`); bad++; }
}
// --ignore <substring> (repeatable): skip files whose path contains it, e.g. a scanner's own demo samples.
const args = process.argv.slice(2); const ignore = [];
for (let i = 0; i < args.length; i++) if (args[i] === '--ignore') { ignore.push(args[i + 1]); args.splice(i, 2); i--; }
const dirs = args.length ? args : ['.next/static', 'dist', 'build', 'out'];
function* walk(d) {
  for (const e of readdirSync(d)) {
    const p = join(d, e); const s = statSync(p);
    if (s.isDirectory()) { if (e !== 'node_modules' && e !== '.git') yield* walk(p); }
    else if (/\.(js|mjs|cjs|css|html|json|map|txt|ts|tsx|jsx|env|toml|yml|yaml)$/.test(e) && s.size < 30_000_000 && !ignore.some((x) => p.includes(x))) yield p;
  }
}
const JWT = /\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}\b/g;
const isServiceRole = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).role === 'service_role'; } catch { return false; } };
let scanned = 0;
for (const d of dirs.filter(existsSync)) for (const f of walk(d)) {
  scanned++; const text = readFileSync(f, 'utf8');
  for (const m of text.match(JWT) ?? []) if (isServiceRole(m)) { console.error(`✗ ${f}: Supabase service_role JWT`); bad++; break; }
  for (const [label, re] of RULES) if (re.test(text)) { console.error(`✗ ${f}: ${label}`); bad++; }
}
console.log(`scanned ${scanned} built file(s); ${bad ? bad + ' finding(s)' : 'clean'}`);
process.exit(bad ? 1 : 0);
