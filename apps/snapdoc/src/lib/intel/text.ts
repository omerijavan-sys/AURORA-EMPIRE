// Small text helpers shared by the receipt and contract analyzers. Built to survive OCR noise: odd spacing,
// "O" for "0" inside numbers, commas vs dots, and currency symbols in front of or behind amounts.

export function cleanLines(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter((l) => l.length > 0);
}

/** Fixes the most common OCR slips inside numbers only (O→0, l/I→1, S→5 between digits). */
export function fixDigits(s: string): string {
  return s.replace(/(?<=\d[.,]?)[Oo](?=[\d.,\s]|$)|(?<=^|[\s$€£])[Oo](?=[.,]\d)/g, "0").replace(/(?<=\d)[lI](?=\d)/g, "1").replace(/(?<=\d)S(?=\d)/g, "5");
}

export const CURRENCIES: { code: string; re: RegExp; symbol: string }[] = [
  { code: "KES", re: /\b(?:KES|KSH|Kshs?|Ksh\.?|KShs?)\b/i, symbol: "KSh" },
  { code: "USD", re: /\bUSD\b|US\$|\$/i, symbol: "$" },
  { code: "EUR", re: /\bEUR\b|€/i, symbol: "€" },
  { code: "GBP", re: /\bGBP\b|£/i, symbol: "£" },
  { code: "UGX", re: /\bUGX\b|\bUSh\b/i, symbol: "USh" },
  { code: "TZS", re: /\bTZS\b|\bTSh\b/i, symbol: "TSh" },
  { code: "NGN", re: /\bNGN\b|₦/i, symbol: "₦" },
  { code: "INR", re: /\bINR\b|₹|\bRs\.?\b/i, symbol: "₹" },
  { code: "ZAR", re: /\bZAR\b/i, symbol: "R" },
];

export function detectCurrency(text: string): string | null {
  let best: { code: string; n: number } | null = null;
  for (const c of CURRENCIES) {
    const n = (text.match(new RegExp(c.re.source, c.re.flags.includes("g") ? c.re.flags : c.re.flags + "g")) ?? []).length;
    if (n && (!best || n > best.n)) best = { code: c.code, n };
  }
  return best?.code ?? null;
}

export function currencySymbol(code: string | null | undefined): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? (code ? `${code} ` : "");
}

export function formatMoney(value: number, currency?: string | null): string {
  const n = value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sym = currencySymbol(currency);
  return sym ? `${sym}${/[A-Za-z]$/.test(sym) ? " " : ""}${n}` : n;
}

/**
 * Parses one money string: "1,234.50", "1.234,50", "1 234.50", "120", "(12.00)" (negative), "-12.00".
 * Returns null for things that are not amounts.
 */
export function parseAmount(raw: string): number | null {
  let s = fixDigits(raw.trim());
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (/^-/.test(s) || /-$/.test(s)) {
    neg = true;
    s = s.replace(/^-|-$/g, "");
  }
  s = s.replace(/[^\d.,\s]/g, "").trim();
  if (!/\d/.test(s)) return null;
  const m = s.match(/^(.*?)[.,](\d{2})$/);
  let whole: string;
  let cents = "00";
  if (m) {
    whole = m[1];
    cents = m[2];
  } else {
    whole = s;
  }
  if (!/^\d{1,3}(?:[.,\s]?\d{3})*$|^\d+$/.test(whole)) return null;
  const v = Number(whole.replace(/[.,\s]/g, "") + "." + cents);
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

/** Money-looking tokens in a line, left to right, with their positions. Requires decimals unless `allowInt`. */
export function findAmounts(line: string, allowInt = false): { value: number; index: number; raw: string }[] {
  const out: { value: number; index: number; raw: string }[] = [];
  const re = allowInt
    ? /-?\(?(?:\d{1,3}(?:[,\s.]\d{3})+|\d+)(?:[.,]\d{2})?\)?-?(?![\d%])/g
    : /-?\(?(?:\d{1,3}(?:[,\s]\d{3})+|\d{1,3}(?:\.\d{3})+(?=,\d{2})|\d+)[.,]\d{2}\)?-?(?![\d%])/g;
  const fixed = fixDigits(line);
  for (const m of fixed.matchAll(re)) {
    const raw = m[0];
    // Skip times (12:30), phone-like runs and percentages.
    const before = fixed.slice(Math.max(0, m.index! - 1), m.index!);
    if (before === ":" || /\d/.test(before)) continue;
    const v = parseAmount(raw);
    if (v !== null) out.push({ value: v, index: m.index!, raw });
  }
  return out;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y >= 70 ? 1900 : 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export interface FoundDate {
  iso: string;
  raw: string;
  index: number;
}

/**
 * Finds calendar dates in text. Numeric dates are read day-first (as in Kenya and most of the world) unless the
 * numbers only make sense month-first, e.g. 12/31/2026.
 */
export function findDates(text: string): FoundDate[] {
  const out: FoundDate[] = [];
  const push = (raw: string, index: number, v: string | null) => {
    if (v && !out.some((d) => d.index === index)) out.push({ iso: v, raw, index });
  };
  const t = fixDigits(text);
  for (const m of t.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) push(m[0], m.index!, iso(+m[1], +m[2], +m[3]));
  for (const m of t.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)) {
    if (out.some((d) => m.index! >= d.index && m.index! < d.index + d.raw.length)) continue;
    const a = +m[1];
    const b = +m[2];
    const y = +m[3];
    push(m[0], m.index!, a > 12 || b <= 12 ? iso(y, b, a) : iso(y, a, b));
  }
  for (const m of t.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?[\\s\\-.]+${MONTH_RE}\\.?[\\s\\-.,]+(\\d{4}|\\d{2})\\b`, "gi")))
    push(m[0], m.index!, iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()] ?? MONTHS[m[2].slice(0, 4).toLowerCase()], +m[1]));
  for (const m of t.matchAll(new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi")))
    push(m[0], m.index!, iso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]));
  return out.sort((a, b) => a.index - b.index);
}

/** Splits prose into sentences/clauses, keeping numbered clause markers with their text. */
export function sentences(text: string): string[] {
  const flat = text
    .replace(/\r/g, "")
    .replace(/-\n(?=[a-z])/g, "") // re-join hyphenated line breaks
    .replace(/\n{2,}/g, "\n\n")
    .replace(/([^\n.;:!?])\n(?!\n|\s*(?:\d+(?:\.\d+)*[.)]|\(?[a-z]\)|[•\-*])\s)/g, "$1 ")
    .replace(/[ \t]+/g, " ");
  return flat
    .split(/(?<=[.;!?])\s+(?=[A-Z(\d"“])|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
}

export function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
}
