import type { Metadata } from "next";
import { DropBoard } from "@/components/drop-board";

export const metadata: Metadata = { title: "Daily drop" };

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="title">Daily drop</h1>
        <p className="mt-1 text-mist">Something new unlocks every night at 8pm.</p>
      </div>
      <DropBoard />
    </div>
  );
}
