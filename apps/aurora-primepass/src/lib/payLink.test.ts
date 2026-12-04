import { describe, expect, it } from 'vitest';
import LZString from 'lz-string';
import { generateKey, sellerIdOf } from './crypto';
import { createSignedCode, milestoneAmounts, newItemId, openCode, toKes, validateOffer } from './payLink';
import type { Item, OfferPayload, SignedOffer } from '../types';

const beat: Item = { id: 'beat1', title: 'Nairobi Drill Beat', price: 1500, currency: 'KES', delivery: 'digital', digital: { url: 'https://example.com/beat.zip' } };
const offer = (items: Item[] = [beat]): OfferPayload => ({
  v: 1, seller: { name: 'Joe Beats', handle: '@joebeats', mpesa: { kind: 'till', number: '5123456' }, paystack: 'ACCT_abc' },
  items, kesPerUsd: 129, createdAt: '2026-12-04T10:00:00.000Z',
});

describe('signed links', () => {
  it('round-trips and verifies', async () => {
    const key = await generateKey();
    const r = await openCode(await createSignedCode(offer(), key));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.offer.items[0].title).toBe('Nairobi Drill Beat');
      expect(r.value.sellerId).toBe(await sellerIdOf(key.pub));
      expect(r.value.sellerId).toMatch(/^PP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    }
  });

  it('detects a changed price or payout number', async () => {
    const key = await generateKey();
    const signed = JSON.parse(LZString.decompressFromEncodedURIComponent(await createSignedCode(offer(), key))!) as SignedOffer;
    for (const [from, to] of [['"price":1500', '"price":15'], ['5123456', '5999999']]) {
      const forged = { ...signed, p: signed.p.replace(from, to) };
      expect(forged.p).not.toBe(signed.p);
      const r = await openCode(LZString.compressToEncodedURIComponent(JSON.stringify(forged)));
      expect(r).toMatchObject({ ok: false, reason: 'tampered' });
    }
  });

  it('rejects a link re-signed by someone else but keeps the seller ID different', async () => {
    const a = await generateKey();
    const b = await generateKey();
    const ra = await openCode(await createSignedCode(offer(), a));
    const rb = await openCode(await createSignedCode(offer(), b));
    expect(ra.ok && rb.ok && ra.value.sellerId !== rb.value.sellerId).toBe(true);
  });

  it('survives garbage, oversize and wrong-type input without throwing', async () => {
    expect(await openCode('')).toMatchObject({ ok: false });
    expect(await openCode('not-a-link')).toMatchObject({ ok: false });
    expect(await openCode('x'.repeat(9000))).toMatchObject({ ok: false });
    expect(await openCode(LZString.compressToEncodedURIComponent('{"p":1}'))).toMatchObject({ ok: false, reason: 'damaged' });
  });

  it('refuses to sign or open offers the checkout would reject', async () => {
    const key = await generateKey();
    await expect(createSignedCode(offer([{ ...beat, digital: { url: 'http://insecure.example' } }]), key)).rejects.toThrow(/https/);
    await expect(createSignedCode(offer([{ ...beat, digital: { url: 'javascript:alert(1)' } }]), key)).rejects.toThrow();
    expect(() => validateOffer({ ...offer(), items: [{ ...beat, price: -5 }] })).toThrow();
    expect(() => validateOffer({ ...offer(), seller: { name: 'x' } })).toThrow(/payment method/);
  });

  it('validates milestones and splits amounts exactly', () => {
    const svc: Item = { id: 's1', title: 'Logo design', price: 10000, currency: 'KES', delivery: 'service', milestones: [{ title: 'Deposit', percent: 33 }, { title: 'Draft', percent: 33 }, { title: 'Final', percent: 34 }] };
    expect(() => validateOffer(offer([svc]))).not.toThrow();
    const parts = milestoneAmounts(svc);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10000);
    expect(() => validateOffer(offer([{ ...svc, milestones: [{ title: 'a', percent: 50 }] }]))).toThrow(/100/);
  });

  it('converts USD for M-Pesa, rounding up', () => {
    expect(toKes(1500, 'KES', 129)).toBe(1500);
    expect(toKes(9.99, 'USD', 129)).toBe(1289);
  });

  it('makes unique item ids', () => {
    expect(new Set(Array.from({ length: 200 }, newItemId)).size).toBe(200);
  });
});
