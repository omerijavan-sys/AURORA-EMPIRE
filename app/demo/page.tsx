import type { Metadata } from "next";
import { DemoInbox } from "@/components/demo-inbox";

export const metadata: Metadata = { title: "Example inbox" };

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="title">See how it works</h1>
      <DemoInbox />
    </div>
  );
}
