import type { Metadata, Viewport } from "next";
import "./globals.css";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "EchoVault — Private voice notes, lectures & meetings",
  description:
    "Record or drop audio, transcribe it with Whisper running 100% in your browser, and get summaries, action items, definitions and flashcards. Your recordings never leave your device.",
  icons: { icon: `${base}/icon.svg`, apple: `${base}/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: "EchoVault", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#050505", viewportFit: "cover", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
