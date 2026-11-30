import type { Metadata } from "next";
import { ReviewDesk } from "@/components/review-desk";

export const metadata: Metadata = { title: "Review desk", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="title">Review desk</h1>
      <ReviewDesk />
    </div>
  );
}
