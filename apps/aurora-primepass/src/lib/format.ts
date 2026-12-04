import type { Currency } from '../types';

export function money(amount: number, currency: Currency): string {
  return currency === 'KES'
    ? `KSh ${amount.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`
    : `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.length >= 9 ? `${d.slice(0, 5)}***${d.slice(-3)}` : '***';
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function orderRef(now = new Date()): string {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  const d = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  return `PP-${d}-${[...a].map((b) => ALPHABET[b % ALPHABET.length]).join('')}`;
}

export function normalizeKenyanPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}
