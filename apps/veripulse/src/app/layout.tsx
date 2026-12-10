import type { Metadata, Viewport } from "next";
import "./globals.css";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "VeriPulse — Cryptographic proof of real media",
  description:
    "Capture photos and voice notes with an on-device ECDSA signature and SHA-256 fingerprint, then prove they were never edited. Runs 100% in your browser.",
  icons: { icon: `${base}/icon.svg`, apple: `${base}/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: "VeriPulse", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#050505", viewportFit: "cover", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
