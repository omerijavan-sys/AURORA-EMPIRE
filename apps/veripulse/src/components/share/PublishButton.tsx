"use client";

import { Share2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { ProofReceipt } from "@/lib/crypto";
import { useVault } from "@/lib/vault";
import { ShareDialog } from "./ShareDialog";

export function PublishButton({ receipt, image, trustScore }: { receipt: ProofReceipt; image?: Blob | string; trustScore?: number | null }) {
  const [open, setOpen] = useState(false);
  const entry = useVault().find((e) => e.receipt.payload.proofId === receipt.payload.proofId);
  return (
    <>
      <Button variant="gold" onClick={() => setOpen(true)}>
        <Share2 className="size-4" /> {entry?.published ? "Share proof again" : "Publish & Share Proof"}
      </Button>
      {open && <ShareDialog receipt={receipt} image={image ?? entry?.thumbnail} trustScore={trustScore} onClose={() => setOpen(false)} />}
    </>
  );
}
