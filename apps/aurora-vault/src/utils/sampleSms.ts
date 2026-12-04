/**
 * Six realistic Kenyan M-Pesa confirmation messages for the 1-click demo.
 * Dates are generated relative to "now" so the 7-day dashboard always has data.
 * Codes are fixed so loading the demo twice is de-duplicated.
 */

function fmtDate(d: Date): string {
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
}
function fmtTime(d: Date): string {
  const h = d.getHours() % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}
function ksh(n: number): string {
  return n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function at(now: Date, daysAgo: number, hour: number, minute: number): Date {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export function buildSampleSms(now = new Date()): string[] {
  let bal = 3_480.5;
  const out: string[] = [];
  const when = (d: Date) => `on ${fmtDate(d)} at ${fmtTime(d)}`;

  // 1. Client payment (Inflow)
  let d = at(now, 6, 9, 42);
  bal += 18_500;
  out.push(
    `TLC4H7J2PQ Confirmed.You have received Ksh18,500.00 from KEVIN OTIENO 0712***890 ${when(d)}  New M-PESA balance is Ksh${ksh(bal)}. Separate personal and business funds through Pochi la Biashara on *334#.`,
  );

  // 2. Buy Goods / Till (Pochi/Till Transfer)
  d = at(now, 5, 18, 47);
  bal -= 2_340;
  out.push(
    `TLD6D4E5F6 Confirmed. Ksh2,340.00 paid to NAIVAS SUPERMARKET WESTLANDS. ${when(d)}.New M-PESA balance is Ksh${ksh(bal)}. Transaction cost, Ksh0.00. Amount you can transact within the day is 497,660.00. Save frequent Tills for quick payment on M-PESA app https://bit.ly/mpesalnk`,
  );

  // 3. Paybill — electricity (Expense)
  d = at(now, 4, 7, 58);
  bal -= 3_000;
  out.push(
    `TLE7G8H9J0 Confirmed. Ksh3,000.00 sent to KPLC PREPAID for account 37184459201 ${when(d)} New M-PESA balance is Ksh${ksh(bal)}. Transaction cost, Ksh0.00.Amount you can transact within the day is 497,000.00. Save frequent paybills for quick payment on M-PESA app https://bit.ly/mpesalnk`,
  );

  // 4. Airtime (Airtime/Data)
  d = at(now, 3, 8, 12);
  bal -= 250;
  out.push(
    `TLF8K1L2M3 confirmed.You bought Ksh250.00 of airtime ${when(d)}.New M-PESA balance is Ksh${ksh(bal)}. Transaction cost, Ksh0.00. Amount you can transact within the day is 499,750.00. Start Investing today with as low as KES 100 & earn daily. Dial *334#.`,
  );

  // 5. Pochi la Biashara (Pochi/Till Transfer)
  d = at(now, 2, 13, 20);
  bal -= 650;
  out.push(
    `TLG9N4P5Q6 Confirmed. Ksh650.00 sent to GRACE WANJIRU ${when(d)}. New M-PESA balance is Ksh${ksh(bal)}. Transaction cost, Ksh0.00. Amount you can transact within the day is 499,350.00.`,
  );

  // 6. Send money to a person, with transaction cost (Expense)
  d = at(now, 1, 16, 5);
  bal -= 4_500 + 33;
  out.push(
    `TLH2R7S8T9 Confirmed. Ksh4,500.00 sent to BRIAN MUTUA 0722***456 ${when(d)}. New M-PESA balance is Ksh${ksh(bal)}. Transaction cost, Ksh33.00. Amount you can transact within the day is 495,500.00. Download new M-PESA app on https://bit.ly/mpesalnk & get 500MB.`,
  );

  return out;
}
