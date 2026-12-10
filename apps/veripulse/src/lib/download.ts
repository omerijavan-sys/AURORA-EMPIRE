import type { ProofReceipt } from "./crypto";

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function receiptFileName(receipt: ProofReceipt): string {
  return `${receipt.payload.fileName}.veripulse.json`;
}

export function downloadReceipt(receipt: ProofReceipt) {
  downloadBlob(new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }), receiptFileName(receipt));
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}
