import type { Metadata } from "next";
import { PublicCertificate } from "@/components/certificate/PublicCertificate";

// Static export builds a single shell at /verify/_/ ; Cloudflare's public/_redirects rewrites every /verify/<id> to it
// and the page reads the real ID from the URL. In `next dev` / server builds, any ID renders directly.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export const metadata: Metadata = {
  title: "VeriPulse certificate — verify an original file",
  description: "Public cryptographic certificate. Drop the file you received to check it is the unedited original.",
};

export default async function VerifyById({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicCertificate initialId={id === "_" ? null : decodeURIComponent(id)} />;
}
