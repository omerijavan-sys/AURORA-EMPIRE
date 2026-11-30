import type { Metadata } from "next";
import { Wall } from "@/components/wall";

export const metadata: Metadata = {
  title: "Confessions wall",
  description: "Sweet, funny and dramatic anonymous crush confessions.",
};

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="title">Confessions wall</h1>
        <p className="mt-1 text-mist">Posts marked Example were written by us to start the wall.</p>
      </div>
      <Wall />
    </div>
  );
}
