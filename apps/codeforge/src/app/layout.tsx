import type { Metadata, Viewport } from "next";
import "./globals.css";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "CodeForge Live — Browser IDE & micro-app playground",
  description:
    "Write, run and share React, HTML/CSS/JS and Python apps right in your browser. Live preview, console, Python via WebAssembly, one-click publishing with QR codes. Free, no servers.",
  icons: { icon: `${base}/icon.svg`, apple: `${base}/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: "CodeForge", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#050505", viewportFit: "cover", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
