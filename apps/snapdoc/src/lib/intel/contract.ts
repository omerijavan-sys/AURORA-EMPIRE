// Contract / notice analysis from OCR text: parties, obligations, deadlines, fees and red-flag terms, each explained
// in plain English. Rule-based and local. It points at clauses worth reading; it is not legal advice.

import { findAmounts, findDates, sentences } from "./text.ts";

export type Severity = "high" | "medium" | "low";

export interface Clause {
  text: string;
  plain: string;
}

export interface RedFlag extends Clause {
  id: string;
  title: string;
  severity: Severity;
}

export interface Deadline extends Clause {
  date: string | null;
  /** e.g. "30 days" for relative deadlines */
  period: string | null;
}

export interface Fee extends Clause {
  amount: number | null;
  label: string;
}

export interface ContractData {
  kind: "contract";
  docType: "contract" | "notice";
  title: string | null;
  parties: string[];
  summary: string;
  obligations: Clause[];
  deadlines: Deadline[];
  fees: Fee[];
  redFlags: RedFlag[];
  riskScore: number; // 0..100
}

interface FlagRule {
  id: string;
  title: string;
  severity: Severity;
  re: RegExp;
  plain: string;
}

const FLAGS: FlagRule[] = [
  { id: "auto-renew", title: "Renews automatically", severity: "high", re: /\b(automatically\s+renew|auto[\s-]?renew|renew(?:s|ed)?\s+automatically|shall\s+renew\s+for\s+(?:a\s+)?(?:successive|further))/i, plain: "The agreement continues and may keep charging you unless you cancel in time. Note the cancellation window." },
  { id: "terminate-discretion", title: "They can end it at will", severity: "high", re: /\b(terminate|cancel|suspend)\b[^.]{0,80}\b(at\s+(?:its|their|our)\s+(?:sole|absolute)\s+discretion|without\s+(?:prior\s+)?(?:notice|cause|reason))/i, plain: "The other side can end or suspend this without warning or a reason, while you may still be bound." },
  { id: "unilateral-change", title: "Terms can change without you", severity: "high", re: /\b(may|reserves?\s+the\s+right\s+to)\s+(?:amend|change|modify|vary|update)\b[^.]{0,60}\b(at\s+any\s+time|from\s+time\s+to\s+time|without\s+(?:prior\s+)?notice|sole\s+discretion)/i, plain: "They can change the deal later, possibly including the price, and your continued use may count as accepting it." },
  { id: "non-refundable", title: "Money is non-refundable", severity: "medium", re: /\b(non[\s-]?refundable|no\s+refunds?|shall\s+not\s+be\s+refunded|forfeit(?:ed|s)?)\b/i, plain: "Money you pay here may be lost even if you cancel or the deal falls through." },
  { id: "penalty", title: "Penalty or late fee", severity: "medium", re: /\b(penalt(?:y|ies)|late\s+(?:payment\s+)?(?:fee|charge)|liquidated\s+damages|surcharge)\b/i, plain: "Paying late or breaking a term costs extra. Check how much and when it starts." },
  { id: "interest", title: "Interest on late payment", severity: "medium", re: /\b(\d{1,2}(?:\.\d+)?\s*%\s*(?:per\s+(?:month|week|day|annum)|p\.?\s?[ma]\.?|monthly|a\s+month)|interest\s+(?:at|of)\s+\d)/i, plain: "Unpaid amounts grow with interest. A monthly rate adds up quickly: 5% a month is about 80% a year." },
  { id: "indemnity", title: "You cover their losses", severity: "high", re: /\b(indemnif(?:y|ies)|hold\s+(?:\w+\s+){0,3}harmless|defend\s+and\s+indemnify)\b/i, plain: "You could have to pay the other side's legal costs or losses, even for claims brought by someone else." },
  { id: "unlimited-liability", title: "Your liability isn't capped", severity: "high", re: /\b(unlimited\s+liability|fully\s+liable|jointly\s+and\s+severally\s+liable|personal(?:ly)?\s+guarant(?:ee|or|y))/i, plain: "Your personal money and property may be at risk, with no upper limit." },
  { id: "liability-cap", title: "Their liability is limited", severity: "medium", re: /\b(shall\s+not\s+be\s+liable|no\s+liability|in\s+no\s+event\s+shall|limitation\s+of\s+liability|liability\s+shall\s+not\s+exceed|as[\s-]is)\b/i, plain: "If something goes wrong on their side, what you can claim back is limited or excluded." },
  { id: "waiver", title: "You give up legal rights", severity: "high", re: /\b(waive[sd]?\s+(?:\w+\s+){0,4}(?:right|claim)|class\s+action|jury\s+trial)\b/i, plain: "You agree not to use some legal options, like going to court as a group or claiming certain rights." },
  { id: "arbitration", title: "Disputes go to private arbitration", severity: "low", re: /\b(binding\s+arbitration|referred\s+to\s+(?:an?\s+)?arbitrat|arbitrator)\b/i, plain: "Disagreements are settled privately, not in court. It can be faster, but appeals are limited and fees may be high." },
  { id: "non-compete", title: "Restricts your future work", severity: "medium", re: /\b(non[\s-]?compet\w*|shall\s+not\s+(?:\w+\s+){0,3}(?:compete|solicit|engage\s+in\s+(?:any\s+)?(?:similar|competing)))/i, plain: "You may not be allowed to work in the same field or with the same clients for a while after this ends." },
  { id: "exclusivity", title: "Locks you in", severity: "low", re: /\b(exclusive(?:ly)?\s+(?:right|supplier|provider|basis)|minimum\s+(?:term|period|commitment)|lock[\s-]?in\s+period)\b/i, plain: "You are tied to this provider for a minimum time or can't use others." },
  { id: "early-termination", title: "Fee to leave early", severity: "medium", re: /\b(early\s+termination|break\s+(?:fee|clause)|cancellation\s+fee|termination\s+fee)\b/i, plain: "Leaving before the end of the term costs money. Find the amount before you sign." },
  { id: "assignment", title: "They can transfer the contract", severity: "low", re: /\b(may\s+assign|transfer\s+(?:this\s+agreement|its\s+rights)|without\s+(?:your|the\s+\w+'s)\s+consent)\b/i, plain: "The other side can hand this agreement to another company without asking you." },
  { id: "data-sharing", title: "Your data may be shared", severity: "medium", re: /\b(share|disclose|sell)\s+(?:\w+\s+){0,4}(?:personal\s+)?(?:data|information)\s+(?:\w+\s+){0,3}(?:third\s+part|affiliates|partners)/i, plain: "Your personal information may go to other companies. Check what and why." },
  { id: "deposit", title: "Deposit deductions", severity: "low", re: /\b(deduct(?:ed|ions?)?\s+from\s+(?:the\s+)?deposit|deposit\s+(?:shall|will|may)\s+(?:be\s+)?(?:retained|withheld|forfeited))/i, plain: "Part or all of your deposit can be kept for damages or unpaid amounts. Photograph the condition at move-in." },
  { id: "eviction", title: "Eviction or repossession", severity: "high", re: /\b(evict(?:ion)?|(?:notice|order)\s+to\s+vacate|vacate\s+(?:the\s+premises\s+)?(?:immediately|forthwith|within)|repossess(?:ion)?|distress\s+for\s+rent|auction(?:eer)?s?)\b/i, plain: "This can lead to losing the property or goods. Act before the deadline and get advice if you dispute it." },
  { id: "legal-action", title: "Threat of legal action", severity: "high", re: /\b(legal\s+(?:action|proceedings)|without\s+further\s+(?:reference|notice)\s+to\s+you|institute\s+proceedings|court\s+summons|demand\s+(?:letter|notice)|debt\s+collect)/i, plain: "If not resolved by the deadline, they say they will go to court or a debt collector. Respond in writing and keep a copy." },
  { id: "confession", title: "Signing away defences", severity: "high", re: /\b(confession\s+of\s+judgment|irrevocabl[ey]\s+(?:authori[sz]e|appoint)|power\s+of\s+attorney)\b/i, plain: "This gives the other side strong powers over your accounts or legal position. Get advice before signing." },
];

const OBLIGATION_RE = /\b(shall|must|agrees?\s+to|undertakes?\s+to|is\s+(?:required|obliged|obligated)\s+to|will\s+be\s+responsible\s+for|is\s+responsible\s+for|covenants?\s+to)\b/i;
const DEADLINE_RE =
  /\b(within\s+(\w+(?:\s*\(\d+\))?)\s+(business\s+|working\s+|calendar\s+)?(days?|weeks?|months?|hours?)|no\s+later\s+than|on\s+or\s+before|by\s+(?:the\s+)?\d|before\s+the|deadline|due\s+(?:date|on|by)|expires?\s+on|notice\s+(?:period\s+)?of\s+(\w+(?:\s*\(\d+\))?)\s+(days?|weeks?|months?)|(\w+(?:\s*\(\d+\))?)\s+(days?|weeks?|months?)['’]?\s+(?:written\s+)?notice|(?:on|by)\s+the\s+\d{1,2}(?:st|nd|rd|th)\s+(?:day\s+)?of\s+(?:each|every)\s+month)/i;
const FEE_RE = /\b(fee|fees|rent|deposit|charge|charges|price|cost|payment|premium|penalty|interest|salary|remuneration|commission|instal(?:l)?ment|amount\s+of)\b/i;

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90 };

function periodText(m: RegExpMatchArray): string | null {
  const groups = [
    [m[2], m[4]],
    [m[5], m[6]],
    [m[7], m[8]],
  ];
  for (const [n, unit] of groups)
    if (n && unit) {
      const digits = n.match(/\d+/)?.[0];
      const num = digits ? Number(digits) : NUM_WORDS[n.toLowerCase()];
      return num ? `${num} ${unit.toLowerCase().replace(/s$/, "")}${num === 1 ? "" : "s"}` : `${n} ${unit}`;
    }
  return null;
}

const trimClause = (s: string, max = 260) => (s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s);

/** Rewrites a legal sentence into plainer words: who must do what. */
export function plainEnglish(s: string): string {
  let t = s
    .replace(/^\s*(?:\d+(?:\.\d+)*[.)]?|\(?[a-z]\)|[ivx]+\))\s*/i, "")
    .replace(/\b(?:hereinafter|hereto|hereby|herein|thereof|therein|hereunder|aforesaid|notwithstanding\s+anything\s+(?:to\s+the\s+contrary\s+)?(?:contained\s+)?herein,?)\b/gi, "")
    .replace(/\bshall\s+not\b/gi, "must not")
    .replace(/\bshall\b/gi, "must")
    .replace(/\bis\s+(?:required|obliged|obligated)\s+to\b/gi, "must")
    .replace(/\bundertakes?\s+to\b/gi, "must")
    .replace(/\bcovenants?\s+to\b/gi, "must")
    .replace(/\bprior\s+to\b/gi, "before")
    .replace(/\bin\s+the\s+event\s+(?:that\s+)?/gi, "if ")
    .replace(/\bpursuant\s+to\b/gi, "under")
    .replace(/\bin\s+accordance\s+with\b/gi, "following")
    .replace(/\bcommence(?:ment)?\b/gi, "start")
    .replace(/\bterminate\b/gi, "end")
    .replace(/\btermination\b/gi, "ending")
    .replace(/\bremit\b/gi, "pay")
    .replace(/\bforthwith\b/gi, "immediately")
    .replace(/\bper\s+annum\b/gi, "a year")
    .replace(/\bper\s+mensem\b/gi, "a month")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return trimClause(t, 220);
}

function findParties(raw: string): string[] {
  const text = raw.replace(/[ \t]*\n[ \t]*(?=\S)/g, " ");
  const parties = new Set<string>();
  const between = text.match(/\bbetween\s+(.{3,80}?)\s*(?:\([^)]*\))?\s*,?\s+and\s+(.{3,80}?)(?:\s*\(|[.;\n])/i);
  if (between) for (const p of [between[1], between[2]]) parties.add(p.replace(/^(?:the\s+)?/i, "").replace(/[,"“”]+$/g, "").trim());
  for (const m of text.matchAll(/\((?:hereinafter\s+)?(?:referred\s+to\s+as\s+)?(?:the\s+)?["“]([A-Z][A-Za-z ]{2,24})["”]\)/g)) parties.add(m[1].trim());
  const to = text.match(/^\s*(?:to|attention|attn)\s*:\s*(.{3,60})$/im);
  if (to) parties.add(to[1].trim());
  return [...parties].filter((p) => p.length >= 3 && p.length <= 80).slice(0, 4);
}

function findTitle(text: string): string | null {
  for (const l of text.split("\n").slice(0, 8)) {
    const t = l.trim();
    if (/\b(agreement|contract|lease|tenancy|notice|terms|policy|memorandum|deed|letter\s+of|offer|invoice|demand)\b/i.test(t) && t.length < 90) return t.replace(/\s+/g, " ");
  }
  return null;
}

export function analyzeContract(text: string, now: Date = new Date()): ContractData {
  const sents = sentences(text);
  const isNotice = /\b(notice|notification|demand|reminder|final\s+warning|summons|eviction|termination\s+letter)\b/i.test(text.slice(0, 400)) && !/\bagreement\b/i.test(text.slice(0, 200));

  const obligations: Clause[] = [];
  const deadlines: Deadline[] = [];
  const fees: Fee[] = [];
  const redFlags: RedFlag[] = [];
  const flagged = new Set<string>();

  for (const s of sents) {
    if (s.length < 12) continue;
    if (OBLIGATION_RE.test(s) && obligations.length < 25) obligations.push({ text: trimClause(s), plain: plainEnglish(s) });

    const dl = s.match(DEADLINE_RE);
    const dates = findDates(s);
    if ((dl || (dates.length && /\b(by|before|until|due|expire|deadline|effective|commenc|from|start|end|vacate|pay)\b/i.test(s))) && deadlines.length < 20) {
      deadlines.push({ text: trimClause(s), plain: plainEnglish(s), date: dates[0]?.iso ?? null, period: dl ? periodText(dl) : null });
    }

    if (FEE_RE.test(s)) {
      const amounts = findAmounts(s, true).filter((a) => a.value >= 1);
      const pct = s.match(/\d{1,2}(?:\.\d+)?\s*%/);
      if ((amounts.length || pct) && fees.length < 20) {
        const label = (s.match(FEE_RE)?.[1] ?? "amount").toLowerCase();
        fees.push({ text: trimClause(s), plain: plainEnglish(s), amount: amounts.length ? Math.max(...amounts.map((a) => a.value)) : null, label: label.charAt(0).toUpperCase() + label.slice(1) });
      }
    }

    for (const f of FLAGS) {
      if (flagged.has(f.id) || !f.re.test(s)) continue;
      flagged.add(f.id);
      redFlags.push({ id: f.id, title: f.title, severity: f.severity, text: trimClause(s), plain: f.plain });
    }
  }

  // Deadlines with a real date come first, soonest first.
  deadlines.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : 0));
  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  redFlags.sort((a, b) => order[a.severity] - order[b.severity]);

  const weight: Record<Severity, number> = { high: 22, medium: 12, low: 5 };
  const riskScore = Math.min(100, redFlags.reduce((s, f) => s + weight[f.severity], 0));

  const parties = findParties(text);
  const today = now.toISOString().slice(0, 10);
  const next = deadlines.find((d) => d.date && d.date >= today);
  const parts: string[] = [];
  parts.push(isNotice ? "This looks like a notice or demand letter." : `This looks like a ${/\blease|tenancy|landlord|tenant\b/i.test(text) ? "lease or tenancy agreement" : /\bemploy(?:ee|er|ment)\b/i.test(text) ? "employment contract" : /\bloan|borrower|lender\b/i.test(text) ? "loan agreement" : "contract"}.`);
  if (parties.length >= 2) parts.push(`It is between ${parties[0]} and ${parties[1]}.`);
  parts.push(`${obligations.length} obligation${obligations.length === 1 ? "" : "s"}, ${deadlines.length} deadline${deadlines.length === 1 ? "" : "s"} and ${fees.length} money term${fees.length === 1 ? "" : "s"} found.`);
  if (next) parts.push(`The next date is ${next.date}.`);
  if (redFlags.length) parts.push(`${redFlags.filter((f) => f.severity === "high").length} high-risk term${redFlags.filter((f) => f.severity === "high").length === 1 ? "" : "s"} to read carefully before you sign or respond.`);
  else parts.push("No common red-flag terms were found, but read it fully before signing.");

  return {
    kind: "contract",
    docType: isNotice ? "notice" : "contract",
    title: findTitle(text),
    parties,
    summary: parts.join(" "),
    obligations,
    deadlines,
    fees,
    redFlags,
    riskScore,
  };
}
