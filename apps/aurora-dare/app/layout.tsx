import "@fontsource/bungee/latin-400.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { BASE } from "@/lib/base";

const title = "Aurora Dare: Truth or Dare party game";
const description = "One phone, your whole crew, total chaos. Spin the bottle, pick truth or dare, record the proof. In Sheng and English.";

export const metadata: Metadata = {
  title,
  description,
  applicationName: "Aurora Dare",
  appleWebApp: { capable: true, title: "Aurora Dare", statusBarStyle: "black" },
  icons: { icon: `${BASE}/icons/icon-192.png`, apple: `${BASE}/icons/apple-180.png` },
  openGraph: { title, description, type: "website", images: [`${BASE}/icons/share.png`] },
  // Set for the website build, so search engines treat the page as the one real address.
  alternates: process.env.NEXT_PUBLIC_CANONICAL_URL ? { canonical: process.env.NEXT_PUBLIC_CANONICAL_URL } : undefined,
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000"),
};

export const viewport: Viewport = { themeColor: "#0A0A0A", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
