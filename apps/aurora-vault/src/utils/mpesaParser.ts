import type { Transaction, TxChannel, TxType } from '../types';

/**
 * Smart M-Pesa SMS parser.
 *
 * Supports the common Safaricom confirmation formats:
 *  - Received:   "XXX Confirmed.You have received Ksh2,500.00 from JOHN KAMAU 0712345678 on 3/12/26 at 10:15 AM ..."
 *  - Send money: "XXX Confirmed. Ksh1,200.00 sent to MARY WANJIKU 0723456789 on 3/12/26 at 2:30 PM. ..."
 *  - Pochi:      "XXX Confirmed. Ksh450.00 sent to JANE AKINYI on 3/12/26 at 1:20 PM. ..." (no phone shown)
 *  - Paybill:    "XXX Confirmed. Ksh3,500.00 sent to KPLC PREPAID for account 54321 on ..."
 *  - Till:       "XXX Confirmed. Ksh850.00 paid to NAIVAS WESTLANDS. on 2/12/26 at 6:45 PM ..."
 *  - Airtime:    "XXX confirmed.You bought Ksh100.00 of airtime on 1/12/26 at 8:12 AM ..."
 *  - Withdraw:   "XXX Confirmed.on 1/12/26 at 4:00 PM Withdraw Ksh2,000.00 from 12345 - AGENT NAME New M-PESA balance ..."
 *  - Deposit:    "XXX Confirmed. On 1/12/26 at 4:00 PM Give Ksh2,000.00 cash to AGENT NAME New M-PESA balance ..."
 */

export type ParsedTransaction = Omit<Transaction, 'id' | 'createdAt'>;

export interface ParseFailure {
  raw: string;
  reason: string;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  failures: ParseFailure[];
}

const AMT = String.raw`Ksh\s?([\d,]+(?:\.\d{1,2})?)`;
const CODE_RE = /\b([A-Z0-9]{10})\b\s*[Cc]onfirmed/;
const SPLIT_RE = /\b[A-Z0-9]{10}\s*[Cc]onfirmed/g;
const DATE_RE = /\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+at\s+(\d{1,2}):(\d{2})\s*([AP]M)?/i;
const COST_RE = new RegExp(String.raw`Transaction cost,?\s*${AMT}`, 'i');
const BALANCE_RE = new RegExp(String.raw`balance (?:is|was)\s*${AMT}`, 'i');
const PHONE_TAIL_RE = /\s+((?:\+?254|0)[\d*]{8,12})$/;
// "on <date>" terminator shared by the patterns below.
const ON_DATE = String.raw`\.?\s*on\s+\d{1,2}\/`;

const PATTERNS: { channel: TxChannel; re: RegExp }[] = [
  { channel: 'received', re: new RegExp(String.raw`received\s+${AMT}\s+from\s+(.+?)\s+on\s+\d{1,2}\/`, 'i') },
  { channel: 'airtime', re: new RegExp(String.raw`bought\s+${AMT}\s+of\s+airtime(?:\s+for\s+(\d+))?`, 'i') },
  { channel: 'till', re: new RegExp(String.raw`${AMT}\s+paid\s+to\s+(.+?)${ON_DATE}`, 'i') },
  { channel: 'paybill', re: new RegExp(String.raw`${AMT}\s+sent\s+to\s+(.+?)\s+for\s+account\s+(.+?)${ON_DATE}`, 'i') },
  { channel: 'sent', re: new RegExp(String.raw`${AMT}\s+sent\s+to\s+(.+?)${ON_DATE}`, 'i') },
  { channel: 'withdraw', re: new RegExp(String.raw`Withdraw\s+${AMT}\s+from\s+(.+?)\s+New\s+M-?PESA`, 'i') },
  { channel: 'deposit', re: new RegExp(String.raw`Give\s+${AMT}\s+cash\s+to\s+(.+?)\s+New\s+M-?PESA`, 'i') },
];

const CATEGORY_RULES: { category: string; re: RegExp }[] = [
  { category: 'Utilities', re: /\b(KPLC|ZUKU|FAIBA|NAIROBI WATER|WATER|DSTV|GOTV|STARTIMES|SAFARICOM HOME|POWER)\b/i },
  { category: 'Groceries', re: /\b(NAIVAS|CARREFOUR|QUICKMART|QUICK MART|CHANDARANA|MAGUNAS|SUPERMARKET|MINI ?MART|MAMA MBOGA|GROCER)/i },
  { category: 'Food & Drinks', re: /\b(JAVA|KFC|CAFE|RESTAURANT|HOTEL|PIZZA|CHICKEN|ARTCAFFE|KITCHEN|BAKERY|BUTCHERY)/i },
  { category: 'Transport & Fuel', re: /\b(UBER|BOLT|LITTLE CAB|SHELL|TOTAL|TOTALENERGIES|RUBIS|OLA|FUEL|PETROL|SACCO|MATATU|PARKING|NTSA)/i },
  { category: 'Hosting & Tech', re: /\b(TRUEHOST|HOSTPINNACLE|KENYA WEB|HOSTING|DIGITALOCEAN|AWS|GOOGLE|MICROSOFT|CLOUD|DOMAIN|SERVER)/i },
  { category: 'Rent & Housing', re: /\b(RENT|APARTMENTS?|ESTATE|PROPERTIES|HOUSING|LANDLORD)\b/i },
  { category: 'Health', re: /\b(HOSPITAL|PHARMACY|CHEMIST|CLINIC|NHIF|SHA|MEDICAL)\b/i },
  { category: 'Education', re: /\b(SCHOOL|ACADEMY|UNIVERSITY|COLLEGE|FEES|HELB)\b/i },
  { category: 'Airtime & Data', re: /\b(DATA BUNDLES?|BUNDLES|AIRTIME)\b/i },
  { category: 'Betting', re: /\b(SPORTPESA|BETIKA|ODIBETS|MOZZART|BET)\b/i },
];

const CHANNEL_DEFAULT_CATEGORY: Record<TxChannel, string> = {
  received: 'Income',
  deposit: 'Cash Deposit',
  sent: 'Transfers',
  pochi: 'Pochi Payments',
  till: 'Shopping',
  paybill: 'Bills',
  airtime: 'Airtime & Data',
  withdraw: 'Cash Withdrawal',
  manual: 'Other',
};

export function toAmount(value: string): number {
  return Math.round(parseFloat(value.replace(/,/g, '')) * 100) / 100;
}

/** Title-case an uppercase M-Pesa name: "NAIVAS SUPERMARKET" -> "Naivas Supermarket". */
export function prettifyName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s\-(/])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
    .replace(/\b(Kplc|Ltd|Sacco|Kfc|Nhif|Sha|Dstv|Gotv|Atm)\b/g, (w) => (w === 'Ltd' ? 'Ltd' : w.toUpperCase()));
}

/** Parse the "on d/m/yy at h:mm AM" fragment into an ISO timestamp (local time). */
export function parseMpesaDate(text: string): string | null {
  const m = text.match(DATE_RE);
  if (!m) return null;
  const [, d, mo, y, h, min, ampm] = m;
  let year = Number(y);
  if (year < 100) year += 2000;
  let hour = Number(h);
  if (ampm) {
    const pm = ampm.toUpperCase() === 'PM';
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  const date = new Date(year, Number(mo) - 1, Number(d), hour, Number(min));
  if (Number.isNaN(date.getTime()) || date.getMonth() !== Number(mo) - 1) return null;
  return date.toISOString();
}

export function inferCategory(counterparty: string, channel: TxChannel, account?: string): string {
  const haystack = `${counterparty} ${account ?? ''}`;
  for (const rule of CATEGORY_RULES) if (rule.re.test(haystack)) return rule.category;
  return CHANNEL_DEFAULT_CATEGORY[channel];
}

export function classify(channel: TxChannel, counterparty: string, account?: string): TxType {
  switch (channel) {
    case 'received':
    case 'deposit':
      return 'Inflow';
    case 'airtime':
      return 'Airtime/Data';
    case 'till':
    case 'pochi':
      return 'Pochi/Till Transfer';
    case 'paybill':
      return /\b(DATA|BUNDLES?|AIRTIME)\b/i.test(`${counterparty} ${account ?? ''}`) ? 'Airtime/Data' : 'Expense';
    default:
      return 'Expense';
  }
}

/** Split a pasted blob containing one or many SMS messages into individual messages. */
export function splitMessages(input: string): string[] {
  const text = input.replace(/\r/g, '').trim();
  if (!text) return [];
  const starts: number[] = [];
  for (const m of text.matchAll(SPLIT_RE)) starts.push(m.index!);
  if (starts.length === 0) {
    return text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  }
  const out: string[] = [];
  const preamble = text.slice(0, starts[0]).trim();
  if (preamble) out.push(preamble);
  starts.forEach((start, i) => out.push(text.slice(start, starts[i + 1] ?? text.length).trim()));
  return out;
}

/** Parse a single M-Pesa SMS. Returns a transaction or a failure reason. */
export function parseMessage(raw: string): ParsedTransaction | ParseFailure {
  const flat = raw.replace(/\s+/g, ' ').trim();
  const code = flat.match(CODE_RE)?.[1];
  if (!code) return { raw, reason: 'No M-Pesa transaction code found' };
  if (/failed|insufficient funds|not (?:been )?completed|cancelled/i.test(flat)) {
    return { raw, reason: 'Failed or cancelled transaction (not recorded)' };
  }

  const date = parseMpesaDate(flat);
  if (!date) return { raw, reason: 'Could not read the date/time' };

  for (const { channel: baseChannel, re } of PATTERNS) {
    const m = flat.match(re);
    if (!m) continue;

    const amount = toAmount(m[1]);
    let channel = baseChannel;
    let counterparty = '';
    let phone: string | undefined;
    let account: string | undefined;

    if (channel === 'airtime') {
      counterparty = m[2] ? `Airtime for ${m[2]}` : 'Safaricom Airtime';
    } else {
      counterparty = (m[2] ?? '').trim().replace(/[.,]$/, '');
      if (channel === 'paybill') account = m[3]?.trim();
      if (channel === 'withdraw') counterparty = counterparty.replace(/^\d+\s*-\s*/, '');
      const phoneMatch = counterparty.match(PHONE_TAIL_RE);
      if (phoneMatch) {
        phone = phoneMatch[1];
        counterparty = counterparty.slice(0, phoneMatch.index).trim();
      }
      // "sent to NAME" without a phone number = Pochi la Biashara payment.
      if (channel === 'sent' && !phone) channel = 'pochi';
    }

    if (!Number.isFinite(amount) || amount <= 0) return { raw, reason: 'Invalid amount' };

    const costMatch = flat.match(COST_RE);
    const balMatch = flat.match(BALANCE_RE);
    const pretty = prettifyName(counterparty) || 'Unknown';

    return {
      code,
      amount,
      cost: costMatch ? toAmount(costMatch[1]) : 0,
      counterparty: pretty,
      phone,
      account,
      date,
      type: classify(channel, counterparty, account),
      channel,
      category: inferCategory(counterparty, channel, account),
      balanceAfter: balMatch ? toAmount(balMatch[1]) : undefined,
      raw: raw.trim(),
      source: 'sms',
    };
  }
  return { raw, reason: 'Unrecognised M-Pesa message format' };
}

export function isFailure(r: ParsedTransaction | ParseFailure): r is ParseFailure {
  return 'reason' in r;
}

/** Parse single or bulk pasted SMS text. Duplicate codes inside the paste are collapsed. */
export function parseMpesaSms(input: string): ParseResult {
  const transactions: ParsedTransaction[] = [];
  const failures: ParseFailure[] = [];
  const seen = new Set<string>();
  for (const msg of splitMessages(input)) {
    const r = parseMessage(msg);
    if (isFailure(r)) failures.push(r);
    else if (seen.has(r.code)) failures.push({ raw: msg, reason: `Duplicate of ${r.code} in this paste` });
    else {
      seen.add(r.code);
      transactions.push(r);
    }
  }
  transactions.sort((a, b) => a.date.localeCompare(b.date));
  return { transactions, failures };
}
