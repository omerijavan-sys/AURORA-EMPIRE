import QRCode from "qrcode";

export function qrDataUrl(text: string, size = 320): Promise<string> {
  const level = text.length > 900 ? "L" : text.length > 300 ? "M" : "Q";
  return QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: level, color: { dark: "#050505", light: "#ffffff" } });
}

/** QR codes top out near 2.9 KB of text at level L. */
export const QR_MAX = 2900;
