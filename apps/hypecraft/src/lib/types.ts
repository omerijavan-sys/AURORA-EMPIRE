export type Product = {
  id: string; seller_id: string; title: string; description?: string | null; category: string; brand?: string | null;
  price_kes: number; compare_at_kes?: number | null; stock: number; images: string[]; video_url?: string | null; color_hex?: string | null;
  sizes?: string[] | null; size_kind?: string | null; tags?: string[] | null; same_day?: boolean; city?: string | null; status?: string;
  rating_avg?: number | null; rating_count?: number; sold_count?: number;
};
export type Seller = {
  id: string; user_id: string | null; store_name: string; slug: string; bio?: string | null; city?: string | null; accent_hex?: string | null;
  kyc_status: "none" | "pending" | "verified" | "rejected"; kyc_kind?: string | null; kyc_doc_path?: string | null; kyc_note?: string | null;
  rating_avg?: number | null; rating_count?: number; is_demo?: boolean;
};
export type Drop = {
  id: string; product_id: string; seller_id: string; headline: string; video_url?: string | null; drop_price_kes: number; drop_stock: number;
  starts_at: string; ends_at: string; viewers: number; product?: Product;
};
export type OrderStatus = "PENDING_PAYMENT" | "ESCROW_VAULT_HELD" | "SHIPPED" | "DELIVERED_RELEASED" | "DISPUTED" | "REFUNDED" | "CANCELLED" | "EXPIRED";
export type OrderItem = { id: number; order_id: string; product_id: string; drop_id?: string | null; title: string; size?: string | null; qty: number; unit_price_kes: number; color_hex?: string | null; image?: string | null };
export type Order = {
  id: string; checkout_id: string; buyer_id: string; seller_id: string; status: OrderStatus; subtotal_kes: number; delivery_kes: number; total_kes: number;
  delivery: { name?: string; city?: string; address?: string; notes?: string }; is_test: boolean; paid_at?: string | null; shipped_at?: string | null;
  released_at?: string | null; created_at: string; items?: OrderItem[];
};
export type BagLine = { product_id: string; title: string; price: number; image?: string; size?: string | null; qty: number; drop_id?: string | null; color?: string | null; seller_id: string };
export type Review = { id: string; product_id: string; buyer_id: string; rating: number; body?: string | null; media?: string[] | null; fit?: string | null; size?: string | null; created_at: string };
