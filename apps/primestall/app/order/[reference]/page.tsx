import { OrderPage } from "@/components/OrderPage";

export const metadata = { title: "Your order · PrimeStall", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return <OrderPage reference={reference} />;
}
