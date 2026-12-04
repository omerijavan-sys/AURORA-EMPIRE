export type TxType = 'Inflow' | 'Expense' | 'Airtime/Data' | 'Pochi/Till Transfer';

export const TX_TYPES: TxType[] = ['Inflow', 'Expense', 'Airtime/Data', 'Pochi/Till Transfer'];

/** How the money moved on M-Pesa. Drives classification. */
export type TxChannel =
  | 'received'
  | 'sent'
  | 'paybill'
  | 'till'
  | 'pochi'
  | 'airtime'
  | 'withdraw'
  | 'deposit'
  | 'manual';

export interface Transaction {
  id: string;
  /** M-Pesa transaction code, e.g. TLC4H7J2PQ. Unique per transaction (used for de-duplication). */
  code: string;
  /** Principal amount in KSh. Always positive; direction is given by `type`. */
  amount: number;
  /** M-Pesa transaction cost (fee) in KSh. */
  cost: number;
  counterparty: string;
  phone?: string;
  account?: string;
  /** ISO 8601 timestamp of the transaction. */
  date: string;
  type: TxType;
  channel: TxChannel;
  category: string;
  /** M-Pesa balance after the transaction, when the SMS includes it. */
  balanceAfter?: number;
  raw?: string;
  source: 'sms' | 'manual';
  createdAt: string;
}

export type GoalColor = 'emerald' | 'cyan' | 'violet' | 'amber' | 'rose';

export interface Contribution {
  id: string;
  amount: number; // negative for withdrawals
  date: string;
  reference: string;
  method: 'stk' | 'auto-stk' | 'withdrawal';
  status: 'pending' | 'success' | 'failed';
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  /** ISO date (yyyy-mm-dd). Funds cannot be withdrawn before this date. null = locked until target reached. */
  lockUntil: string | null;
  color: GoalColor;
  /** % of every imported inflow auto-locked into this jar via STK Push (0 = off). */
  autoSavePercent: number;
  contributions: Contribution[];
  createdAt: string;
}

export interface Settings {
  businessName: string;
  /** M-Pesa phone used for STK Push prompts. */
  phone: string;
  /** Manually entered cash on hand. null = derive from latest M-Pesa balance / net flow. */
  cashOverride: number | null;
  burnWindow: 7 | 14 | 30;
}

export const DEFAULT_SETTINGS: Settings = {
  businessName: 'My Hustle',
  phone: '',
  cashOverride: null,
  burnWindow: 30,
};
