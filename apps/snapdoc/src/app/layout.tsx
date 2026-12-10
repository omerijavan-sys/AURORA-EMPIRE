import type { Metadata, Viewport } from "next";
import "./globals.css";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "SnapDoc Studio — Scan, read and sign documents on your device",
  description:
    "Scan documents with your camera, clean them up, extract text with OCR that runs in your browser, analyse receipts and contracts, and export signed multi-page PDFs. Nothing is uploaded.",
  icons: { icon: `${base}/icon.svg`, apple: `${base}/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: "SnapDoc", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#050505", viewportFit: "cover", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
