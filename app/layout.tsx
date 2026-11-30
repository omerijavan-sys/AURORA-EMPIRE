import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { Heart } from "@/components/art";
import { BottomBar, Boot } from "@/components/chrome";
import { PrimegramCard } from "@/components/primegram";
import "./globals.css";

const shrikhand = localFont({
  src: "../node_modules/@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2",
  variable: "--font-display",
  display: "swap",
  weight: "400",
});

const title = "Aurora Crush: who has a crush on you?";
const description = "Make your link, post it on your Status and get anonymous crush confessions. For fun, 18+, be kind.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: title, template: "%s | Aurora Crush" },
  description,
  applicationName: "Aurora Crush",
  openGraph: { title, description, siteName: "Aurora Crush", type: "website", images: [{ url: "/og.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-180.png" },
};

export const viewport: Viewport = { themeColor: "#0A0A0A", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={shrikhand.variable}>
      <body className="font-sans antialiased">
        <div className="aurora" aria-hidden="true" />
        <div className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-28">
          <header className="flex items-center justify-between py-3">
            <Link href="/" prefetch={false} className="flex min-h-[44px] items-center gap-2 font-display text-xl">
              <Heart fill="#FF2D55" className="h-6 w-6" />
              Aurora Crush
            </Link>
            <Link href="/safety" prefetch={false} className="btn-small">
              Safety
            </Link>
          </header>
          <main className="flex-1">{children}</main>
          <PrimegramCard />
          <footer className="pt-10 text-center text-sm text-mist">
            <p>For fun only, 18+, be kind.</p>
            <p>
              <Link href="/safety" prefetch={false} className="inline-block py-2 underline underline-offset-4">
                Rules, privacy and help
              </Link>
            </p>
          </footer>
        </div>
        <BottomBar />
        <Boot />
      </body>
    </html>
  );
}
