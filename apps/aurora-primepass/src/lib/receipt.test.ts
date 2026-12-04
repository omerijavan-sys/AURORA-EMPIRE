import { describe, expect, it } from 'vitest';
import LZString from 'lz-string';
import { readReceipt, receiptCode, receiptToOrder } from './receipt';
import type { Order } from '../types';

const order: Order = {
  ref: 'PP-261204-ABC234', offerId: 'abcdef1234', sellerId: 'PP-1111-2222-3333', sellerName: 'Joe Beats', itemId: 'beat1', title: 'Beat Pack',
  amount: 10000, currency: 'KES', method: 'mpesa', providerRef: 'SIMXYZ', delivery: 'service', mode: 'test', createdAt: '2026-12-04T10:00:00.000Z',
  milestone: { index: 0, of: 3, title: 'Deposit' },
};

describe('receipts', () => {
  it('round-trips, keeps milestone and mode', async () => {
    const r = await readReceipt(await receiptCode(order));
    expect(r.ok && r.intact).toBe(true);
    if (r.ok) {
      const back = receiptToOrder(r.data);
      expect(back).toMatchObject({ ref: order.ref, amount: 10000, mode: 'test', milestone: { index: 0, of: 3, title: 'Deposit' } });
    }
  });

  it('accepts a full verify URL as well as a bare code', async () => {
    const code = await receiptCode(order);
    expect((await readReceipt(`https://x.example/pay?verify=${code}`)).ok).toBe(true);
  });

  it('flags an edited amount as not intact', async () => {
    const parsed = JSON.parse(LZString.decompressFromEncodedURIComponent(await receiptCode(order))!);
    parsed.d.a = 1;
    const r = await readReceipt(LZString.compressToEncodedURIComponent(JSON.stringify(parsed)));
    expect(r).toMatchObject({ ok: true, intact: false });
  });

  it('rejects junk', async () => {
    expect(await readReceipt('junk')).toEqual({ ok: false });
    expect(await readReceipt('')).toEqual({ ok: false });
  });
});
