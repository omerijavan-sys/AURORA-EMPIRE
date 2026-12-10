import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PrimeStall: sell from your link in bio",
  description: "A mobile-first creator storefront: digital downloads, 1:1 bookings, paid communities and affiliate links, with M-Pesa and card checkout.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#050505",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="aurora-bg min-h-dvh text-[#f5f5f7]">{children}</body>
    </html>
  );
}
