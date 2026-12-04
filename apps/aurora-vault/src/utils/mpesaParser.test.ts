import { describe, expect, it } from 'vitest';
import { parseMessage, parseMpesaSms, splitMessages, isFailure, parseMpesaDate } from './mpesaParser';
import { buildSampleSms } from './sampleSms';

const ok = (raw: string) => {
  const r = parseMessage(raw);
  if (isFailure(r)) throw new Error(r.reason);
  return r;
};

describe('mpesaParser', () => {
  it('parses received money as Inflow with phone and balance', () => {
    const t = ok('SLK4H7J2PQ Confirmed.You have received Ksh2,500.00 from JOHN KAMAU 0712345678 on 3/12/26 at 10:15 AM  New M-PESA balance is Ksh12,340.50.');
    expect(t).toMatchObject({ code: 'SLK4H7J2PQ', amount: 2500, type: 'Inflow', counterparty: 'John Kamau', phone: '0712345678', balanceAfter: 12340.5, cost: 0 });
    expect(new Date(t.date).getHours()).toBe(10);
  });

  it('parses send money with transaction cost as Expense', () => {
    const t = ok('SLK5A1B2C3 Confirmed. Ksh1,200.00 sent to MARY WANJIKU 0723456789 on 3/12/26 at 2:30 PM. New M-PESA balance is Ksh11,140.50. Transaction cost, Ksh13.00.');
    expect(t).toMatchObject({ amount: 1200, cost: 13, type: 'Expense', channel: 'sent', counterparty: 'Mary Wanjiku' });
    expect(new Date(t.date).getHours()).toBe(14);
  });

  it('treats send without phone as Pochi la Biashara', () => {
    const t = ok('SLK9N4P5Q6 Confirmed. Ksh450.00 sent to JANE AKINYI on 30/11/26 at 1:20 PM. New M-PESA balance is Ksh900.00. Transaction cost, Ksh0.00.');
    expect(t).toMatchObject({ channel: 'pochi', type: 'Pochi/Till Transfer', counterparty: 'Jane Akinyi' });
  });

  it('parses Buy Goods till payments', () => {
    const t = ok('SLK6D4E5F6 Confirmed. Ksh850.00 paid to NAIVAS SUPERMARKET WESTLANDS. on 2/12/26 at 6:45 PM.New M-PESA balance is Ksh10,290.50. Transaction cost, Ksh0.00.');
    expect(t).toMatchObject({ amount: 850, type: 'Pochi/Till Transfer', counterparty: 'Naivas Supermarket Westlands', category: 'Groceries' });
  });

  it('parses paybill with account and categorises utilities', () => {
    const t = ok('SLK7G8H9J0 Confirmed. Ksh3,500.00 sent to KPLC PREPAID for account 54321098765 on 1/12/26 at 9:00 AM New M-PESA balance is Ksh6,790.50. Transaction cost, Ksh0.00.');
    expect(t).toMatchObject({ channel: 'paybill', type: 'Expense', account: '54321098765', category: 'Utilities' });
  });

  it('classifies data bundle paybill as Airtime/Data', () => {
    const t = ok('SLA1B2C3D4 Confirmed. Ksh1,000.00 sent to SAFARICOM DATA BUNDLES for account SAFARICOM DATA BUNDLES on 1/12/26 at 9:00 AM New M-PESA balance is Ksh100.00.');
    expect(t.type).toBe('Airtime/Data');
  });

  it('parses airtime purchases', () => {
    const t = ok('SLK8K1L2M3 confirmed.You bought Ksh100.00 of airtime on 1/12/26 at 8:12 AM.New M-PESA balance is Ksh6,690.50. Transaction cost, Ksh0.00.');
    expect(t).toMatchObject({ amount: 100, type: 'Airtime/Data' });
  });

  it('parses agent withdrawals', () => {
    const t = ok('SLM1N2P3Q4 Confirmed.on 1/12/26 at 4:05 PM Withdraw Ksh2,000.00 from 123456 - JUJA MOBILE SHOP New M-PESA balance is Ksh4,690.50. Transaction cost, Ksh29.00.');
    expect(t).toMatchObject({ channel: 'withdraw', amount: 2000, cost: 29, counterparty: 'Juja Mobile Shop', type: 'Expense' });
  });

  it('splits bulk pastes and de-duplicates codes', () => {
    const samples = buildSampleSms();
    const blob = [...samples, samples[0]].join('\n');
    expect(splitMessages(blob)).toHaveLength(7);
    const r = parseMpesaSms(blob);
    expect(r.transactions).toHaveLength(6);
    expect(r.failures).toHaveLength(1);
  });

  it('classifies all six samples into the four types', () => {
    const r = parseMpesaSms(buildSampleSms().join('\n\n'));
    expect(r.failures).toEqual([]);
    expect(r.transactions.map((t) => t.type)).toEqual(['Inflow', 'Pochi/Till Transfer', 'Expense', 'Airtime/Data', 'Pochi/Till Transfer', 'Expense']);
  });

  it('rejects junk and invalid dates', () => {
    expect(isFailure(parseMessage('hello world'))).toBe(true);
    expect(parseMpesaDate('on 31/2/26 at 1:00 PM')).toBeNull();
    expect(new Date(parseMpesaDate('on 1/1/26 at 12:05 AM')!).getHours()).toBe(0);
  });
});
