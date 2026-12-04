import { useDeferredValue, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileSearch,
  ListChecks,
  Radar,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { scanCode } from './utils/secretScanner';
import type { Finding, PassedCheck } from './utils/secretScanner';
import { auditConfig } from './utils/headerAudit';
import { buildReport } from './utils/score';
import type { Report } from './utils/score';
import { buildRemediationPrompt } from './utils/prompt';
import { CHECKLIST, GROUPS } from './data/checklist';
import type { Answer } from './data/checklist';
import { SAMPLE_CODE, SAMPLE_HEADERS, SAMPLE_SQL } from './data/samples';
import { copyText, downloadText, nativeBridge, shareText } from './utils/clipboard';

type Tab = 'scan' | 'config' | 'check' | 'report';

const TABS: { id: Tab; label: string; Icon: typeof Radar }[] = [
  { id: 'scan', label: 'Code Scanner', Icon: FileSearch },
  { id: 'config', label: 'Config & Headers', Icon: Radar },
  { id: 'check', label: 'Checklist', Icon: ListChecks },
  { id: 'report', label: 'Report', Icon: ShieldCheck },
];

const sevColor = (s: 'critical' | 'warning') => (s === 'critical' ? '#f43f5e' : '#fbbf24');
const scoreColor = (n: number) => (n >= 75 ? '#22d3ee' : n >= 55 ? '#fbbf24' : '#f43f5e');

function ScoreRing({ score, size = 140, grade }: { score: number | null; size?: number; grade?: string }) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : score / 100;
  const color = score === null ? '#475569' : scoreColor(score);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ filter: `drop-shadow(0 0 8px ${color})`, transition: 'stroke-dasharray 0.6s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="mono font-bold leading-none" style={{ fontSize: size * 0.3, color }}>
          {score === null ? '--' : score}
        </div>
        {grade && <div className="mono mt-1 text-[9px] tracking-[0.2em] text-white/50">{grade}</div>}
      </div>
    </div>
  );
}

function Badge({ sev }: { sev: 'critical' | 'warning' }) {
  const c = sevColor(sev);
  return (
    <span className="mono rounded px-1.5 py-0.5 text-[10px] font-bold tracking-widest" style={{ color: c, border: `1px solid ${c}66`, background: `${c}18` }}>
      {sev === 'critical' ? 'CRITICAL' : 'WARNING'}
    </span>
  );
}

function FindingCard({ f }: { f: Finding }) {
  const c = sevColor(f.severity);
  return (
    <div className="panel fadein overflow-hidden" style={{ borderLeft: `3px solid ${c}` }}>
      <details>
        <summary className="p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge sev={f.severity} />
            <span className="mono text-[10px] tracking-wider text-white/40">{f.category.toUpperCase()}</span>
            {f.line > 0 && <span className="mono ml-auto text-[11px] text-white/50">L{f.line}</span>}
          </div>
          <div className="mt-1.5 text-[14px] font-semibold">{f.title}</div>
          {f.evidence && <pre className="mono mt-2 overflow-x-auto rounded-md bg-black/50 px-2.5 py-2 text-[11.5px] text-cyan-100/80">{f.evidence}</pre>}
        </summary>
        <div className="space-y-2 border-t border-white/10 px-3.5 py-3 text-[13px] leading-relaxed">
          <p>
            <span className="mono text-[10px] tracking-widest text-white/40">RISK </span>
            {f.why}
          </p>
          <p>
            <span className="mono text-[10px] tracking-widest" style={{ color: '#22d3ee' }}>FIX </span>
            {f.fix}
          </p>
        </div>
      </details>
    </div>
  );
}

function PassedList({ items }: { items: PassedCheck[] }) {
  if (!items.length) return null;
  return (
    <details className="panel mt-3 p-3.5">
      <summary className="flex items-center gap-2 text-[13px] font-semibold text-cyan-200">
        <CheckCircle2 size={16} /> {items.length} check{items.length === 1 ? '' : 's'} passed
      </summary>
      <ul className="mt-2.5 space-y-1.5">
        {items.map((p) => (
          <li key={p.ruleId} className="flex items-start gap-2 text-[12.5px] text-white/70">
            <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-cyan-300" />
            {p.title}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Summary({ critical, warning }: { critical: number; warning: number }) {
  return (
    <div className="mono flex flex-wrap gap-3 text-[12px]">
      <span style={{ color: '#f43f5e' }}>{critical} critical</span>
      <span style={{ color: '#fbbf24' }}>{warning} warning</span>
    </div>
  );
}

function InputPanel(props: {
  title: string;
  hint: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  samples: { label: string; text: string }[];
  accept?: string;
  rows?: number;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f && f.size < 1_500_000) props.onChange(await f.text()); // read locally, never uploaded
  };
  return (
    <div className="panel p-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-[13px] font-bold tracking-wide">{props.title}</h2>
        <span className="mono text-[10px] tracking-wider text-cyan-300/70">LOCAL ONLY</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {props.samples.map((s) => (
            <button key={s.label} className="btn !px-2.5 !py-1.5 !text-[11.5px]" onClick={() => props.onChange(s.text)}>
              {s.label}
            </button>
          ))}
          <button className="btn !px-2.5 !py-1.5 !text-[11.5px]" onClick={() => fileRef.current?.click()}>
            <Upload size={13} /> Open file
          </button>
          <button className="btn !px-2.5 !py-1.5 !text-[11.5px]" onClick={() => props.onChange('')} aria-label="Clear">
            <Trash2 size={13} /> Clear
          </button>
        </div>
      </div>
      <input ref={fileRef} type="file" accept={props.accept} className="hidden" onChange={onFile} />
      <textarea
        className="field mono"
        rows={props.rows ?? 12}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        data-lpignore="true"
        placeholder={props.placeholder}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <p className="mt-2 text-[11.5px] leading-snug text-white/45">{props.hint}</p>
    </div>
  );
}

function FindingsView({ findings, passed, empty }: { findings: Finding[]; passed: PassedCheck[]; empty: string }) {
  if (!findings.length && !passed.length) return <div className="panel mt-3 p-4 text-center text-[13px] text-white/45">{empty}</div>;
  const crit = findings.filter((f) => f.severity === 'critical').length;
  return (
    <div className="mt-3">
      <div className="mb-2 flex items-center justify-between">
        <Summary critical={crit} warning={findings.length - crit} />
        {!findings.length && <span className="mono text-[12px] text-cyan-300">NO ISSUES DETECTED</span>}
      </div>
      <div className="space-y-2.5">
        {findings.map((f) => (
          <FindingCard key={f.id} f={f} />
        ))}
      </div>
      <PassedList items={passed} />
    </div>
  );
}

function ReportView({ report, prompt, goto }: { report: Report; prompt: string; goto: (t: Tab) => void }) {
  const [msg, setMsg] = useState('');
  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(''), 2200);
  };
  const native = nativeBridge() !== null;
  const canShare = native || typeof navigator.share === 'function';
  if (!report.analyzed)
    return (
      <div className="panel p-6 text-center">
        <ShieldAlert className="mx-auto text-white/30" size={36} />
        <p className="mt-3 text-[14px] text-white/60">Nothing audited yet. Paste code, check headers or answer the checklist and your Sentinel score appears here.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn btn-primary" onClick={() => goto('scan')}>Scan code</button>
          <button className="btn" onClick={() => goto('check')}>Open checklist</button>
        </div>
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-5 p-4">
        <ScoreRing score={report.score} grade={report.grade} size={150} />
        <div className="min-w-[180px] flex-1">
          <div className="mono text-[10px] tracking-[0.25em] text-white/40">SENTINEL SECURITY SCORE</div>
          <div className="mt-1 text-xl font-bold" style={{ color: scoreColor(report.score ?? 0) }}>{report.grade}</div>
          <div className="mono mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 py-2"><div className="text-lg font-bold text-rose-400">{report.critical.length}</div><div className="text-[9px] tracking-widest text-white/50">CRITICAL</div></div>
            <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 py-2"><div className="text-lg font-bold text-amber-300">{report.warning.length + report.checklistFails.length}</div><div className="text-[9px] tracking-widest text-white/50">WARNING</div></div>
            <div className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 py-2"><div className="text-lg font-bold text-cyan-300">{report.passed.length}</div><div className="text-[9px] tracking-widest text-white/50">PASSED</div></div>
          </div>
        </div>
      </div>

      <div className="panel p-3.5">
        <div className="flex items-center gap-2">
          <ClipboardCheck size={16} className="text-cyan-300" />
          <h2 className="text-[13px] font-bold tracking-wide">1-CLICK AI REMEDIATION PROMPT</h2>
        </div>
        <p className="mt-1 text-[12px] text-white/50">Paste into Claude Code. Secrets are masked, the prompt never contains your code.</p>
        <textarea readOnly className="field mono mt-2.5" rows={10} value={prompt} onFocus={(e) => e.currentTarget.select()} />
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={async () => flash((await copyText(prompt)) ? 'Prompt copied ✓' : 'Copy failed: select the text manually')}>
            <Copy size={15} /> Copy prompt
          </button>
          {canShare && (
            <button className="btn" onClick={async () => flash((await shareText(prompt)) ? 'Opened share ✓' : 'Share unavailable')}>
              <Share2 size={15} /> Share
            </button>
          )}
          {!native && (
            <button className="btn" onClick={() => { downloadText('sentinel-remediation-prompt.md', prompt); flash('Saved .md ✓'); }}>
              <Download size={15} /> Download .md
            </button>
          )}
          <span className="mono self-center text-[11px] text-cyan-300">{msg}</span>
        </div>
      </div>

      {report.critical.length > 0 && <div><h3 className="mono mb-2 text-[11px] tracking-[0.2em] text-rose-400">CRITICAL ({report.critical.length})</h3><div className="space-y-2.5">{report.critical.map((f) => <FindingCard key={f.id + f.ruleId} f={f} />)}</div></div>}
      {report.warning.length > 0 && <div><h3 className="mono mb-2 text-[11px] tracking-[0.2em] text-amber-300">WARNINGS ({report.warning.length})</h3><div className="space-y-2.5">{report.warning.map((f) => <FindingCard key={f.id + f.ruleId} f={f} />)}</div></div>}
      {report.checklistFails.length > 0 && (
        <div>
          <h3 className="mono mb-2 text-[11px] tracking-[0.2em] text-amber-300">CHECKLIST GAPS ({report.checklistFails.length})</h3>
          <div className="space-y-2.5">
            {report.checklistFails.map((c) => (
              <div key={c.id} className="panel p-3.5" style={{ borderLeft: `3px solid ${sevColor(c.severity)}` }}>
                <div className="flex items-center gap-2"><Badge sev={c.severity} />{c.unsure && <span className="mono text-[10px] text-white/40">UNVERIFIED</span>}</div>
                <div className="mt-1.5 text-[13.5px] font-semibold">{c.q}</div>
                <p className="mt-1.5 text-[12.5px] text-white/65"><span className="mono text-[10px] tracking-widest text-cyan-300">FIX </span>{c.fix}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      <PassedList items={report.passed} />
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('scan');
  const [code, setCode] = useState('');
  const [cfg, setCfg] = useState('');
  const [answers, setAnswers] = useState<Record<string, Answer | undefined>>({});

  const deferredCode = useDeferredValue(code);
  const deferredCfg = useDeferredValue(cfg);
  const scan = useMemo(() => scanCode(deferredCode), [deferredCode]);
  const config = useMemo(() => auditConfig(deferredCfg), [deferredCfg]);
  const report = useMemo(() => buildReport(scan, config, answers), [scan, config, answers]);
  const prompt = useMemo(() => buildRemediationPrompt(report, scan.findings, config.findings), [report, scan, config]);
  const answered = Object.values(answers).filter(Boolean).length;

  return (
    <div className="min-h-screen pb-24" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#04060a]/85 backdrop-blur-xl" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,0.3)]">
            <ShieldCheck size={20} className="text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h1 className="mono text-[15px] font-bold leading-none tracking-[0.22em]">AURORA SENTINEL</h1>
            <div className="mono mt-1 text-[9.5px] tracking-[0.2em] text-white/40">BY AURORA EMPIRE • 100% CLIENT-SIDE</div>
          </div>
          <button onClick={() => setTab('report')} className="ml-auto flex items-center gap-2" aria-label="Open report">
            <div className="mono hidden text-right text-[10px] leading-tight text-white/45 sm:block">SCORE<br />{report.grade}</div>
            <ScoreRing score={report.score} size={44} />
          </button>
        </div>
        <nav className="no-scrollbar mx-auto flex max-w-5xl gap-1.5 overflow-x-auto px-4 pb-2.5">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`mono flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-[11.5px] font-semibold tracking-wide transition ${tab === id ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.2)]' : 'border-white/10 bg-white/5 text-white/55'}`}
            >
              <Icon size={14} />
              {label}
              {id === 'check' && <span className="text-white/40">{answered}/{CHECKLIST.length}</span>}
              {id === 'report' && report.critical.length > 0 && <span className="rounded bg-rose-500/80 px-1 text-[10px] text-white">{report.critical.length}</span>}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-4">
        {tab === 'scan' && (
          <section className="fadein">
            <InputPanel
              title="PASTE CODE, SQL OR .ENV"
              value={code}
              onChange={setCode}
              rows={14}
              accept=".ts,.tsx,.js,.jsx,.mjs,.json,.env,.sql,.toml,.txt,.md"
              placeholder={'// Paste a React/TS file, supabase client setup, .env, or SQL migration…'}
              samples={[{ label: 'Vulnerable sample', text: SAMPLE_CODE }, { label: 'SQL sample', text: SAMPLE_SQL }]}
              hint={<>Scans for Supabase <span className="mono">service_role</span> JWTs, Stripe/Paystack live keys, Daraja secrets, public-env leaks, XSS sinks, SQL/PostgREST injection, RLS mistakes and more. Secrets are masked everywhere. Nothing is uploaded or stored.</>}
            />
            <FindingsView findings={scan.findings} passed={scan.passed} empty="Paste something above and findings appear instantly." />
          </section>
        )}

        {tab === 'config' && (
          <section className="fadein">
            <InputPanel
              title="PASTE HEADERS OR CONFIG"
              value={cfg}
              onChange={setCfg}
              rows={10}
              accept=".json,.toml,.txt"
              placeholder={'Paste response headers (curl -I https://your-app.vercel.app), a vercel.json, or supabase/config.toml'}
              samples={[{ label: 'Header sample', text: SAMPLE_HEADERS }]}
              hint="Browsers cannot safely read another site's headers, so paste them from curl -I or the Network tab. Checks HSTS, CSP, frame, referrer, cookie flags, CORS wildcards and Supabase auth config."
            />
            <FindingsView findings={config.findings} passed={config.passed} empty="Paste headers or a config file to audit it." />
          </section>
        )}

        {tab === 'check' && (
          <section className="fadein space-y-5">
            <div className="panel flex items-center gap-3 p-3.5">
              <ListChecks className="text-cyan-300" size={18} />
              <div className="text-[13px] text-white/70">Vercel + Supabase vibe-code audit. Answer honestly: <span className="text-white">“Not sure”</span> counts against you until verified.</div>
              <div className="mono ml-auto text-[12px] text-cyan-300">{answered}/{CHECKLIST.length}</div>
            </div>
            {GROUPS.map((g) => (
              <div key={g}>
                <h3 className="mono mb-2 text-[11px] tracking-[0.2em] text-white/45">{g.toUpperCase()}</h3>
                <div className="space-y-2.5">
                  {CHECKLIST.filter((c) => c.group === g).map((c) => {
                    const a = answers[c.id];
                    const set = (v: Answer) => setAnswers((s) => ({ ...s, [c.id]: s[c.id] === v ? undefined : v }));
                    return (
                      <div key={c.id} className="panel p-3.5" style={{ borderLeft: `3px solid ${a === 'yes' ? '#22d3ee' : a ? sevColor(c.severity) : 'rgba(255,255,255,0.12)'}` }}>
                        <div className="flex items-start gap-2">
                          <div className="flex-1">
                            <div className="text-[13.5px] font-semibold leading-snug">{c.q}</div>
                            <div className="mt-1 text-[12px] text-white/45">{c.help}</div>
                          </div>
                          <Badge sev={c.severity} />
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2">
                          {([['yes', 'Yes', CheckCircle2], ['no', 'No', XCircle], ['unsure', 'Not sure', AlertTriangle]] as const).map(([v, label, Icon]) => (
                            <button
                              key={v}
                              onClick={() => set(v)}
                              className="btn !py-2 !text-[12px]"
                              style={a === v ? { borderColor: v === 'yes' ? '#22d3ee' : v === 'no' ? '#f43f5e' : '#fbbf24', background: v === 'yes' ? 'rgba(34,211,238,0.15)' : v === 'no' ? 'rgba(244,63,94,0.15)' : 'rgba(251,191,36,0.15)' } : undefined}
                            >
                              <Icon size={14} /> {label}
                            </button>
                          ))}
                        </div>
                        {(a === 'no' || a === 'unsure') && <p className="mt-2.5 rounded-md bg-black/40 px-2.5 py-2 text-[12px] leading-relaxed text-white/70"><span className="mono text-[10px] tracking-widest text-cyan-300">FIX </span>{c.fix}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex justify-between gap-2">
              <button className="btn" onClick={() => setAnswers({})}><Trash2 size={14} /> Reset answers</button>
              <button className="btn btn-primary" onClick={() => setTab('report')}>View report</button>
            </div>
          </section>
        )}

        {tab === 'report' && (
          <section className="fadein">
            <ReportView report={report} prompt={prompt} goto={setTab} />
          </section>
        )}
      </main>

      <footer className="mono mt-10 pb-6 text-center text-[10px] tracking-[0.2em] text-white/30" style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}>
        AURORA EMPIRE • SENTINEL • NOTHING LEAVES THIS DEVICE
      </footer>
    </div>
  );
}
