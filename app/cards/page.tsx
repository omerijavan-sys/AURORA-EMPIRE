import type { Metadata } from "next";
import { CardStudio } from "@/components/card-studio";

export const metadata: Metadata = { title: "Status cards" };

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="title">Status cards</h1>
      <CardStudio />
    </div>
  );
}
