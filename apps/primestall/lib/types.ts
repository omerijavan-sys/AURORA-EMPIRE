// Shared shapes for the storefront, used by the browser, the Worker routes and the local (no-backend) mode.

export type ProductType = "download" | "coaching" | "community" | "link";
export type Currency = "KES" | "USD";
export const CURRENCIES: Currency[] = ["KES", "USD"];

export interface Bump {
  title: string;
  description: string;
  priceMinor: number;
}

export interface CoachingConfig {
  durationMin: number; // 15–180
  days: number[]; // 0 = Sunday … 6 = Saturday, in the creator's time zone
  startHour: number; // first slot starts here (local time)
  endHour: number; // last slot ends by here
  tzOffsetMin: number; // creator's UTC offset in minutes (Nairobi = 180)
  leadHours: number; // earliest bookable slot is this many hours from now
  horizonDays: number; // how far ahead buyers can book
}

/** What buyers can see. */
export interface Product {
  id: string;
  type: ProductType;
  title: string;
  subtitle: string;
  description: string;
  emoji: string;
  priceMinor: number;
  compareAtMinor: number | null; // shows a crimson "-30%" badge when higher than price
  badge: string; // urgency text, e.g. "Only 5 left this week"
  cta: string;
  active: boolean;
  affiliateBps: number; // promoter commission for this product (0 = use the store default)
  bump: Bump | null;
  coaching: CoachingConfig | null;
  community: { platform: string } | null;
  link: { url: string } | null; // affiliate / outbound link products are free clicks
}

/** Revealed only after a confirmed payment (never sent to the public store). */
export interface ProductSecret {
  fileUrl?: string; // private download URL (Google Drive, Dropbox, S3 …)
  fileKey?: string; // or a file uploaded to the optional R2 bucket
  fileName?: string;
  meetingUrl?: string; // coaching call link (Google Meet, Zoom …)
  inviteUrl?: string; // community invite (WhatsApp, Telegram, Discord …)
  bumpFileUrl?: string; // what the order bump delivers
  bumpFileKey?: string;
}

export interface EditableProduct extends Product {
  secret: ProductSecret;
}

export interface Socials {
  instagram?: string;
  tiktok?: string;
  x?: string;
  youtube?: string;
  whatsapp?: string;
}

export interface Profile {
  displayName: string;
  bio: string;
  avatarUrl: string;
  avatarEmoji: string;
  socials: Socials;
  accent: "gold" | "crimson" | "emerald" | "violet";
  affiliateBps: number; // store-wide default promoter commission
}

export interface Discount {
  id: string;
  code: string;
  kind: "percent" | "amount";
  value: number; // bps for percent, minor units for amount
  productId: string | null;
  maxUses: number | null;
  expiresAt: number | null;
  active: boolean;
}

export interface PublicStore {
  username: string;
  currency: Currency;
  profile: Profile;
  products: Product[];
}

export interface CreatorStore extends PublicStore {
  products: EditableProduct[];
  discounts: Discount[];
  payout: { subaccount: string | null; label: string | null };
}

export interface Affiliate {
  id: string;
  code: string;
  name: string;
  email: string | null;
  commissionBps: number;
  active: boolean;
  createdAt: number;
}

export type OrderStatus = "pending" | "paid" | "failed" | "flagged";
export type PayMethod = "mpesa" | "card" | "free" | "mock";

export interface OrderSummary {
  reference: string;
  productId: string;
  productTitle: string;
  buyerEmail: string;
  buyerName: string | null;
  method: PayMethod;
  mode: "live" | "test" | "mock";
  currency: Currency;
  totalMinor: number;
  platformFeeMinor: number;
  affiliateMinor: number;
  creatorNetMinor: number;
  discountCode: string | null;
  affiliateCode: string | null;
  slotStart: number | null;
  status: OrderStatus;
  statusNote: string | null;
  createdAt: number;
  paidAt: number | null;
}

export interface CheckoutRequest {
  username: string;
  productId: string;
  email: string;
  name?: string;
  phone?: string; // required for M-Pesa
  method: "mpesa" | "card";
  discountCode?: string;
  bump?: boolean;
  slotStart?: number;
  ref?: string; // affiliate code
}

export interface Quote {
  currency: Currency;
  subtotal: number;
  discount: number;
  bump: number;
  total: number;
  platformFee: number;
  affiliate: number;
  creatorNet: number;
  discountCode: string | null;
  discountError: string | null;
}

export interface Deliverable {
  kind: "download" | "booking" | "community" | "bump";
  title: string;
  url?: string; // signed + expiring for files
  expiresAt?: number;
  slotStart?: number;
  durationMin?: number;
  note?: string;
}

export interface OrderView {
  reference: string;
  status: OrderStatus;
  statusNote: string | null;
  product: { title: string; type: ProductType; emoji: string };
  store: { username: string; displayName: string };
  currency: Currency;
  totalMinor: number;
  buyerEmail: string;
  deliverables: Deliverable[];
}

export type InitResult =
  | { status: "free"; reference: string; orderUrl: string }
  | { status: "redirect"; reference: string; orderUrl: string; authorizationUrl: string }
  | { status: "stk"; reference: string; orderUrl: string; displayText: string }
  | { status: "mock"; reference: string; orderUrl: string; accessKey: string };

export interface Health {
  ok: true;
  db: boolean;
  paystack: "live" | "test" | "mock";
  feeBps: number;
  files: boolean;
}
