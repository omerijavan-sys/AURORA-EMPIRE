export type Currency = 'KES' | 'USD';
export type DeliveryType = 'digital' | 'service' | 'pickup';

export const DELIVERY_LABEL: Record<DeliveryType, string> = {
  digital: 'Instant Digital Download',
  service: 'Custom Service Milestone',
  pickup: 'Physical Pickup',
};

export interface Milestone { title: string; percent: number }

export interface Item {
  id: string;
  title: string;
  description?: string;
  price: number;
  currency: Currency;
  delivery: DeliveryType;
  /** Shown to the buyer after payment. NOTE: it travels inside the link, so anyone holding the link can read it. */
  digital?: { url?: string; note?: string };
  milestones?: Milestone[];
  pickup?: { location: string; window?: string };
}

export interface MpesaDestination {
  kind: 'till' | 'paybill' | 'phone';
  number: string;
  account?: string;
}

export interface Seller {
  name: string;
  /** e.g. @beatsbyjoe — display only. */
  handle: string;
  mpesa?: MpesaDestination;
  /** Paystack subaccount code (ACCT_…) or business handle. */
  paystack?: string;
}

/** The signed content of a checkout link. */
export interface OfferPayload {
  v: 1;
  seller: Seller;
  items: Item[];
  /** KES per 1 USD, set by the seller, used only to charge USD items through M-Pesa. */
  kesPerUsd: number;
  createdAt: string;
}

/** What actually goes in `?pay=`: the payload as a string, the seller's public key and an ECDSA signature. */
export interface SignedOffer {
  p: string;
  k: { x: string; y: string };
  s: string;
}

export type PayMethod = 'mpesa' | 'paystack';
export type OrderMode = 'test' | 'live';

export interface Order {
  ref: string;
  offerId: string;
  sellerId: string;
  sellerName: string;
  itemId: string;
  title: string;
  amount: number;
  currency: Currency;
  /** KSh actually charged (differs from `amount` for USD items paid by M-Pesa). */
  chargedKes?: number;
  method: PayMethod;
  /** Provider reference, e.g. the M-Pesa receipt code. */
  providerRef?: string;
  buyerPhone?: string;
  milestone?: { index: number; of: number; title: string };
  delivery: DeliveryType;
  mode: OrderMode;
  createdAt: string;
}
