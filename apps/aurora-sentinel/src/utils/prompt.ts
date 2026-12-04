import type { Report } from './score';
import type { Finding } from './secretScanner';

function fmt(f: Finding, n: number, source: string): string {
  const loc = f.line > 0 ? `${source}, line ${f.line}` : source;
  return [
    `${n}. **${f.title}** (rule \`${f.ruleId}\`, ${loc})`,
    f.evidence ? `   - Evidence (secrets masked): \`${f.evidence.replace(/`/g, "'")}\`` : '',
    `   - Risk: ${f.why}`,
    `   - Required fix: ${f.fix}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Builds the one-click remediation prompt. It contains rule names, line numbers,
 * masked evidence and fixes — never a full secret and never the pasted code.
 */
export function buildRemediationPrompt(report: Report, scanFindings: Finding[], configFindings: Finding[]): string {
  const scanIds = new Set(scanFindings.map((f) => f.id + f.ruleId));
  const crit = report.critical;
  const warn = report.warning;
  const source = (f: Finding) => (scanIds.has(f.id + f.ruleId) ? 'scanned code' : 'config/headers');
  const hasLeak = [...crit, ...warn].some((f) => f.category === 'Secrets');

  const parts: string[] = [];
  parts.push(
    `You are a senior application-security engineer working in my repository (React + Vite + TypeScript, deployed on Vercel, backend on Supabase). An automated audit by Aurora Sentinel scored it **${report.score ?? 'n/a'}/100 (${report.grade})**. Fix every issue below. Work through the repo, find each location (use the rule, line and masked evidence to search), patch it, and explain each change briefly.`,
  );
  parts.push(
    [
      '## Ground rules',
      '- NEVER print, log, commit or echo a real secret. Reference env var names only.',
      '- Secrets go in server-only environment variables (Vercel project settings / Supabase secrets). Nothing secret may use a VITE_, NEXT_PUBLIC_, REACT_APP_ or EXPO_PUBLIC_ prefix.',
      '- Privileged operations (service_role, payments, Daraja, webhooks) run only in server functions / Edge Functions. The browser uses the anon key and relies on RLS.',
      '- Make minimal, reviewable changes. Do not break existing features. Add or update tests where they exist.',
    ].join('\n'),
  );
  if (hasLeak) {
    parts.push(
      [
        '## Step 0: rotate leaked credentials (cannot be fixed by code alone)',
        'Secrets were found in the scanned input. Treat them as compromised. List every provider whose key must be rotated (Supabase, Stripe, Paystack, Safaricom Daraja, AWS, GitHub, AI providers, database passwords) and give me the exact dashboard steps. Then update the code to read the new values from env vars.',
      ].join('\n'),
    );
  }
  if (crit.length) parts.push(['## Critical (fix first)', ...crit.map((f, i) => fmt(f, i + 1, source(f)))].join('\n\n'));
  if (warn.length) parts.push(['## Warnings', ...warn.map((f, i) => fmt(f, i + 1, source(f)))].join('\n\n'));
  if (report.checklistFails.length) {
    parts.push(
      [
        '## Supabase + Vercel checklist gaps (I answered No or Not sure)',
        ...report.checklistFails.map(
          (c, i) => `${i + 1}. [${c.severity.toUpperCase()}${c.unsure ? ', unverified' : ''}] ${c.q}\n   - Required: ${c.fix}`,
        ),
        'For anything marked "unverified", inspect the repo/config and tell me whether it is actually satisfied before changing it.',
      ].join('\n\n'),
    );
  }
  if (!crit.length && !warn.length && !report.checklistFails.length) {
    parts.push('No issues were flagged. Do a brief review of the repo for the same classes of problems (secrets, XSS, SQL/PostgREST injection, RLS, CORS, auth redirects) and report anything the scanner could not see.');
  }
  parts.push(
    [
      '## Definition of done',
      '1. A short changelog: file, what changed, which finding it closes.',
      '2. SQL migration(s) for any RLS / policy / storage changes, ready to run.',
      '3. A list of env vars to create or rename (names only) and which must be rotated.',
      '4. Re-run a search for service_role, sk_live, VITE_*SECRET*, dangerouslySetInnerHTML and eval to confirm nothing remains.',
    ].join('\n'),
  );
  void configFindings;
  return parts.join('\n\n');
}
