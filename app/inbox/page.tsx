import type { Metadata } from "next";
import { MyInbox } from "@/components/my-inbox";

export const metadata: Metadata = { title: "Your inbox", robots: { index: false } };

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="title">Your inbox</h1>
      <MyInbox />
    </div>
  );
}
