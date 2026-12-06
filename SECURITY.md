# Security of auroraprime.co.ke

What protects the site, what to switch on, and what to do when something goes wrong.
The controls come from the shared security kit; the parts that run on the site are vendored in `lib/security/` (see its README).

## What is in place

| Layer | What it does | Where |
|---|---|---|
| Response headers on every page | `nosniff`, `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`, a `Permissions-Policy` that keeps camera, microphone and location for this site only, and a **Content-Security-Policy in report-only mode** | `scripts/security-headers.mjs` writes `vercel.json` and `netlify.toml` (`npm run headers`); a test fails if they drift |
| `/api/motion` (billed per video) | 20 requests/min per IP, cooldown after 5 wrong access codes from one IP (cooldown grows each time), 16 KB body cap, refuses to run if the limit store is unreachable, errors never show internals | `lib/guard.js`, wired in `api/motion.js` |
| `/api/weather` | 60 requests/min per IP, same safe errors and headers; keeps its cache header | `api/weather.js` |
| `/api/csp-report` | Collects CSP violation reports (short fields only, no query strings), always answers 204 | `lib/csp-report.js` |
| Secret scanning | gitleaks on every push and PR, plus a scan of everything that gets published, plus an optional pre-commit hook | `.github/workflows/security.yml`, `.gitleaks.toml`, `scripts/pre-commit` |

The scan allows the fake keys inside **Aurora Sentinel** (a secret scanner whose demo samples contain pretend `sk_live_` keys). Nothing else is allowlisted.

## Turn on (owner actions; none of this is in the code)

1. **Shared limits (recommended).** Without it, limits are per server instance, which stops floods but not a slow attacker spread over many instances.
   Create a free Upstash Redis database and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as secret environment variables on Vercel/Netlify. No code change.
2. **Client IP source.** Detected automatically on Vercel (`VERCEL`) and Netlify (`NETLIFY`). If the domain is proxied through Cloudflare, set `TRUSTED_PROXY=cloudflare`, but only if the origin accepts traffic from Cloudflare alone.
   If the real IP can't be determined all visitors share one bucket; the logs will show `ip: unknown`.
3. **Access code.** `MOTION_ACCESS_CODE` should be long and random (`openssl rand -base64 24`). Rotate it if it was ever pasted anywhere.
4. **Host.** Headers only work on Vercel or Netlify. **GitHub Pages cannot set headers**; if `auroraprime.co.ke` points at Pages (`.nojekyll` is present), move the domain to Vercel or Netlify.
5. **Branch protection.** Require the `security` workflow before merging to `main`; enable GitHub secret scanning + push protection.

## Promote the CSP from report-only to enforcing

1. Deploy. Browsers now send violations to `/api/csp-report`; they appear as `csp.violation` lines in the function logs.
2. After about a week of normal traffic, add every legitimate origin that shows up to `CSP` in `scripts/security-headers.mjs`, run `npm run headers`, deploy.
3. When a week passes with no legitimate violations, rename the header key to `Content-Security-Policy` in the script and redeploy. Keep a rollback commit ready.
4. Later hardening: the policy still allows inline scripts (`'unsafe-inline'`) because the chat and dare pages use them. Removing that needs a nonce per page, i.e. a build change in those apps.

HSTS is deliberately **not** set here: Vercel and Netlify already send it on their managed HTTPS, and a weaker value from this file would lower it.
Check once after deploy: `curl -sI https://auroraprime.co.ke | grep -i -E "strict-transport|content-security|x-frame"`.

## Before applying `backend/` (not live yet)

These are recommendations only; the backend is waiting on approval and has its own tests, so I did not change it.
- All four Edge Functions answer `Access-Control-Allow-Origin: *`. Restrict to `https://auroraprime.co.ke` and `https://aurora-empire.vercel.app` (echo only an allowlisted `Origin`).
- `aurora-ai-chat` and `store-upload` run with `verify_jwt = false` and the service-role key. The database functions do the real checks, which is a sound design, but add per-IP rate limits at the function entry (the daily/minute limits in SQL are per user, not per anonymous caller) and keep the service-role key out of anything but those functions.
- Only the browser-side Supabase anon key and URL belong in the site bundle (`VITE_SUPABASE_*`); the scan already enforces that.

## If a key leaks

1. Rotate it first (Vercel AI Gateway key, `MOTION_ACCESS_CODE`, Supabase keys, Paystack/M-Pesa keys), then remove it from history, then check logs for abuse.
2. Set a spending budget on the AI Gateway key so a leak has a ceiling.
3. Report a vulnerability privately through this repository's Security tab (GitHub private vulnerability reporting).

## Known gaps

- `test/seo.test.js` and `test/store.test.js` had 2 failing checks before this work (the sitemap lists 27 pages, a test expects 26). They are unrelated to security and untouched; the security workflow runs only the motion, weather and security tests until they are fixed.
