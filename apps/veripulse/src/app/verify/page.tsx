import type { Metadata } from "next";
import { PublicCertificate } from "@/components/certificate/PublicCertificate";

export const metadata: Metadata = {
  title: "VeriPulse certificate — verify an original file",
  description: "Public cryptographic certificate. Drop the file you received to check it is the unedited original.",
};

export default function VerifyByQuery() {
  return <PublicCertificate />;
}
