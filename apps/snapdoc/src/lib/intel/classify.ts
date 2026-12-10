// Decides whether scanned text is a receipt/invoice, a contract/notice, or a general document, then runs the
// matching analyzer. Everything is keyword and layout scoring: fast, offline, explainable.

import { analyzeContract, type ContractData } from "./contract.ts";
import { extractReceipt, type ReceiptData } from "./receipt.ts";
import { cleanLines, findAmounts, sentences } from "./text.ts";

export type DocKind = "receipt" | "contract" | "general";

export interface Classification {
  kind: DocKind;
  confidence: number; // 0..1
  scores: { receipt: number; contract: number };
  reasons: string[];
}

export interface GeneralData {
  kind: "general";
  wordCount: number;
  keyLines: string[];
}

export type Insights = ReceiptData | ContractData | GeneralData;

const RECEIPT_WORDS: [RegExp, number, string][] = [
  [/\b(sub[\s-]?total|grand\s*total|total\s*due|amount\s*due)\b/i, 3, "has a total line"],
  [/\btotal\b/i, 1.5, ""],
  [/\b(v\.?a\.?t|tax)\b/i, 1, "mentions tax/VAT"],
  [/\b(receipt|cash\s*sale|till|pos|cashier|served\s+by|tendered|change)\b/i, 2.5, "reads like a till receipt"],
  [/\b(invoice|bill\s*to|due\s*date|invoice\s*(?:no|#))\b/i, 2.5, "reads like an invoice"],
  [/\b(m-?pesa|paybill|till\s*no|visa|mastercard|card\s*ending|cash)\b/i, 1.5, "shows a payment method"],
  [/\b(qty|quantity|unit\s*price|item|description|@)\b/i, 1, ""],
  [/\b(kra\s*pin|etr|cu\s*serial|cu\s*invoice)\b/i, 2, "has KRA/ETR details"],
];

const CONTRACT_WORDS: [RegExp, number, string][] = [
  [/\b(agreement|contract|lease|tenancy|memorandum|deed)\b/i, 3, "calls itself an agreement"],
  [/\b(shall|hereby|hereinafter|whereas|herein|thereof|pursuant)\b/i, 2.5, "uses legal wording"],
  [/\b(party|parties|landlord|tenant|employer|employee|lessor|lessee|borrower|lender|licensee|contractor)\b/i, 2, "names parties"],
  [/\b(terms\s+and\s+conditions|clause|section|governing\s+law|jurisdiction|termination|indemn)\w*/i, 2, "has contract clauses"],
  [/\b(notice|notification|demand|summons|hereby\s+notified|take\s+notice)\b/i, 2, "reads like a notice"],
  [/\b(signature|signed|witness|dated\s+this)\b/i, 1, ""],
];

export function classify(text: string): Classification {
  const lines = cleanLines(text);
  const reasons: string[] = [];
  let receipt = 0;
  let contract = 0;
  for (const [re, w, why] of RECEIPT_WORDS)
    if (re.test(text)) {
      receipt += w;
      if (why) reasons.push(`receipt: ${why}`);
    }
  for (const [re, w, why] of CONTRACT_WORDS)
    if (re.test(text)) {
      contract += w;
      if (why) reasons.push(`contract: ${why}`);
    }

  // Layout: receipts are many short lines ending in prices; contracts are long sentences.
  const priced = lines.filter((l) => /\d[.,]\d{2}\s*[A-Z]?$/.test(l) && findAmounts(l).length).length;
  if (lines.length) {
    const share = priced / lines.length;
    receipt += Math.min(4, share * 8);
    if (share > 0.25) reasons.push(`receipt: ${Math.round(share * 100)}% of lines end in an amount`);
  }
  const sents = sentences(text);
  const long = sents.filter((s) => s.split(/\s+/).length >= 18).length;
  contract += Math.min(4, long * 0.5);
  if (long >= 4) reasons.push(`contract: ${long} long sentences`);
  const legalCount = (text.match(/\b(shall|must|agree[sd]?)\b/gi) ?? []).length;
  contract += Math.min(3, legalCount * 0.3);

  const top = Math.max(receipt, contract);
  const gap = Math.abs(receipt - contract);
  let kind: DocKind = "general";
  if (top >= 4 && gap >= 1.5) kind = receipt > contract ? "receipt" : "contract";
  const confidence = kind === "general" ? 0.3 : Math.min(0.98, 0.45 + gap / 20 + top / 40);
  return { kind, confidence: Math.round(confidence * 100) / 100, scores: { receipt: Math.round(receipt * 10) / 10, contract: Math.round(contract * 10) / 10 }, reasons };
}

export function analyze(text: string, kind?: DocKind, now: Date = new Date()): Insights {
  const k = kind ?? classify(text).kind;
  if (k === "receipt") return extractReceipt(text, now);
  if (k === "contract") return analyzeContract(text, now);
  const lines = cleanLines(text);
  return {
    kind: "general",
    wordCount: (text.match(/\S+/g) ?? []).length,
    keyLines: lines.filter((l) => l.length > 3 && /[A-Za-z]/.test(l)).slice(0, 5),
  };
}
