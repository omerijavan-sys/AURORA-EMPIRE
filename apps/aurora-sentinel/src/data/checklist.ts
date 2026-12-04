export type Answer = 'yes' | 'no' | 'unsure';

export interface CheckItem {
  id: string;
  group: string;
  q: string;
  help: string;
  severity: 'critical' | 'warning';
  fix: string;
}

export const GROUPS = ['Row Level Security', 'Keys & secrets', 'Storage', 'Auth & redirects', 'CORS, headers & edge'] as const;

export const CHECKLIST: CheckItem[] = [
  { id: 'rls-enabled', group: 'Row Level Security', severity: 'critical', q: 'RLS is enabled on every table in the public schema.', help: 'Tables without RLS are fully open to the anon key through the Data API.', fix: 'Run: alter table public.<table> enable row level security; for every table, then add policies. Check Supabase → Advisors → Security.' },
  { id: 'rls-policies', group: 'Row Level Security', severity: 'critical', q: 'Policies are scoped to auth.uid() and none use using (true) for writes.', help: 'A policy that always passes is no policy.', fix: 'Replace open policies with: create policy "own rows" on public.<table> for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);' },
  { id: 'rls-anon', group: 'Row Level Security', severity: 'critical', q: 'I tested logged out with the anon key: only intentionally public data is readable.', help: 'The anon key is public by design; RLS is the only gate.', fix: 'Test with curl and the anon key against /rest/v1/<table>. Anything returned must be meant for the public.' },
  { id: 'rls-views', group: 'Row Level Security', severity: 'warning', q: 'Views use security_invoker = true (or are not exposed to the API).', help: 'Views run as their owner by default and can bypass RLS.', fix: 'create view ... with (security_invoker = true) as ...; or move the view to a private schema.' },
  { id: 'rls-definer', group: 'Row Level Security', severity: 'warning', q: 'SECURITY DEFINER functions set search_path and are not executable by anon unless needed.', help: 'Definer functions run with elevated rights.', fix: 'Add set search_path = public, pg_temp and run: revoke execute on function <fn> from anon, public;' },
  { id: 'rls-test', group: 'Row Level Security', severity: 'warning', q: 'I tested with two different users: cross-user reads and writes are denied.', help: 'Most real leaks are tenant-to-tenant, not anonymous.', fix: 'Write a test that signs in as user A and tries to read/update user B’s row; it must return nothing or error.' },

  { id: 'key-service', group: 'Keys & secrets', severity: 'critical', q: 'The service_role key exists only in server env vars, never in client code or VITE_/NEXT_PUBLIC_ variables.', help: 'It bypasses RLS completely.', fix: 'Move privileged calls to a Vercel function or Edge Function; read the key from a server-only env var.' },
  { id: 'key-rotated', group: 'Keys & secrets', severity: 'critical', q: 'Any key that was ever committed, pasted in a chat or shown in a screenshot has been rotated.', help: 'Deleting a line does not un-leak it; git history and caches keep it.', fix: 'Rotate each exposed key in its provider (Supabase, Stripe, Paystack, Daraja, AI providers) and redeploy with the new value.' },
  { id: 'key-env-git', group: 'Keys & secrets', severity: 'critical', q: '.env files are git-ignored and absent from git history.', help: 'Public repos are scanned by bots within minutes.', fix: 'Add .env* to .gitignore, run git rm --cached, and purge history with git filter-repo if a secret was committed. Rotate regardless.' },
  { id: 'key-payments', group: 'Keys & secrets', severity: 'critical', q: 'Stripe, Paystack and Daraja secrets are used only in server functions, and webhooks/callbacks are verified.', help: 'Forged callbacks mark orders paid without payment.', fix: 'Verify Stripe-Signature / Paystack x-paystack-signature (HMAC SHA512), and for Daraja validate callback source and match amounts to the order server-side.' },
  { id: 'key-vercel', group: 'Keys & secrets', severity: 'warning', q: 'Vercel env vars holding secrets are marked Sensitive and scoped to the right environments.', help: 'Preview deployments are often shared widely.', fix: 'In Vercel → Settings → Environment Variables, mark secrets Sensitive and limit Preview scope.' },

  { id: 'bucket-private', group: 'Storage', severity: 'critical', q: 'Buckets with user files are private and served with signed URLs.', help: 'Public buckets are readable by anyone with the URL.', fix: 'Set the bucket to private and use createSignedUrl() with a short expiry.' },
  { id: 'bucket-policies', group: 'Storage', severity: 'critical', q: 'storage.objects policies restrict by bucket_id and owner folder (auth.uid()).', help: 'Without policies, users can read or overwrite each other’s files.', fix: "create policy \"own folder\" on storage.objects for all to authenticated using (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);" },
  { id: 'bucket-limits', group: 'Storage', severity: 'warning', q: 'Upload size limits and allowed MIME types are set on buckets.', help: 'Prevents abuse and script uploads.', fix: 'Set file_size_limit and allowed_mime_types on each bucket.' },

  { id: 'auth-site-url', group: 'Auth & redirects', severity: 'critical', q: 'Site URL is the production URL and the redirect allow-list has exact URLs only (no wildcards, no localhost in prod).', help: 'Loose redirects let attackers capture auth tokens.', fix: 'Supabase → Authentication → URL Configuration: set Site URL and list exact redirect URLs.' },
  { id: 'auth-confirm', group: 'Auth & redirects', severity: 'warning', q: 'Email confirmation is required, minimum password length is 8+, and leaked-password protection is on.', help: 'Stops throw-away and weak accounts.', fix: 'Enable confirmations and set password requirements in Authentication → Providers/Policies.' },
  { id: 'auth-getuser', group: 'Auth & redirects', severity: 'warning', q: 'Server code authorises with auth.getUser(), not getSession().', help: 'getSession() trusts the cookie without re-validation.', fix: 'Replace server-side getSession() with getUser() in middleware, route handlers and server actions.' },
  { id: 'auth-open-redirect', group: 'Auth & redirects', severity: 'warning', q: 'next / redirect query parameters are validated against an allow-list.', help: 'Open redirects power phishing.', fix: "Only accept relative paths starting with a single '/', or exact allow-listed origins." },
  { id: 'auth-rate', group: 'Auth & redirects', severity: 'warning', q: 'Sign-up, OTP and password-reset are rate limited and/or protected by CAPTCHA.', help: 'Stops SMS-pumping and credential stuffing.', fix: 'Enable Supabase CAPTCHA protection and rate limits; add Vercel WAF or Upstash rate limiting to custom endpoints.' },

  { id: 'cors-wild', group: 'CORS, headers & edge', severity: 'critical', q: 'CORS is not * on authenticated endpoints, and credentials are never combined with a wildcard.', help: 'Any site could call your API as the user.', fix: 'Return an exact allow-list of origins with Vary: Origin.' },
  { id: 'headers', group: 'CORS, headers & edge', severity: 'warning', q: 'vercel.json sets CSP, HSTS, X-Content-Type-Options and Referrer-Policy.', help: 'Defence in depth against XSS and downgrade attacks.', fix: 'Add a headers block in vercel.json (use the Config & Headers tab to verify).' },
  { id: 'edge-validate', group: 'CORS, headers & edge', severity: 'warning', q: 'API routes validate input with a schema (e.g. zod) and check auth before doing work.', help: 'Unvalidated input leads to injection and mass assignment.', fix: 'Parse every body/query with zod, reject unknown fields, and derive user_id from the session.' },
  { id: 'logs', group: 'CORS, headers & edge', severity: 'warning', q: 'No secrets or personal data appear in logs or error messages returned to clients.', help: 'Logs are widely readable and long-lived.', fix: 'Remove sensitive console.log calls and return generic error messages; log details server-side only.' },
  { id: 'deps', group: 'CORS, headers & edge', severity: 'warning', q: 'npm audit is clean, the lockfile is committed and Dependabot/Renovate is on.', help: 'Supply-chain issues are a common entry point.', fix: 'Run npm audit fix, commit package-lock.json, enable Dependabot security updates.' },
];
