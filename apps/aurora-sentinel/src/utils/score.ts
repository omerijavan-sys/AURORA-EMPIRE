import type { Finding, PassedCheck } from './secretScanner';
import type { Answer } from '../data/checklist';
import { CHECKLIST } from '../data/checklist';

export interface Report {
  score: number | null;
  grade: string;
  critical: Finding[];
  warning: Finding[];
  passed: PassedCheck[];
  checklistFails: { id: string; q: string; severity: 'critical' | 'warning'; fix: string; unsure: boolean }[];
  analyzed: boolean;
}

export const GRADES: [number, string][] = [
  [90, 'HARDENED'],
  [75, 'SOLID'],
  [55, 'EXPOSED'],
  [0, 'BREACH-READY'],
];

export function gradeFor(score: number): string {
  return (GRADES.find(([min]) => score >= min) ?? GRADES[GRADES.length - 1])[1];
}

export function buildReport(
  scan: { findings: Finding[]; passed: PassedCheck[] },
  config: { findings: Finding[]; passed: PassedCheck[] },
  answers: Record<string, Answer | undefined>,
): Report {
  const findings = [...scan.findings, ...config.findings];
  const critical = findings.filter((f) => f.severity === 'critical');
  const warning = findings.filter((f) => f.severity === 'warning');

  const passed: PassedCheck[] = [...scan.passed, ...config.passed];
  const checklistFails: Report['checklistFails'] = [];
  let checkPenalty = 0;
  let answered = 0;
  for (const item of CHECKLIST) {
    const a = answers[item.id];
    if (!a) continue;
    answered++;
    if (a === 'yes') passed.push({ ruleId: item.id, title: item.q });
    else {
      const w = item.severity === 'critical' ? 6 : 2.5;
      checkPenalty += a === 'no' ? w : w / 2;
      checklistFails.push({ id: item.id, q: item.q, severity: item.severity, fix: item.fix, unsure: a === 'unsure' });
    }
  }

  const analyzed = scan.passed.length + scan.findings.length + config.passed.length + config.findings.length + answered > 0;
  if (!analyzed) return { score: null, grade: 'NO DATA', critical, warning, passed, checklistFails, analyzed };

  const scanPenalty = Math.min(55, critical.length * 12 + warning.length * 4);
  const score = Math.max(0, Math.round(100 - scanPenalty - Math.min(45, checkPenalty)));
  return { score, grade: gradeFor(score), critical, warning, passed, checklistFails, analyzed };
}
