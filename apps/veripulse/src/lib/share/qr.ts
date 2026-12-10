import QRCode from "qrcode";

function level(text: string) {
  return text.length > 900 ? "L" : text.length > 300 ? "M" : "Q";
}

export async function qrCanvas(text: string, size: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, text, { width: size, margin: 1, errorCorrectionLevel: level(text), color: { dark: "#050505", light: "#ffffff" } });
  return canvas;
}

export function qrDataUrl(text: string, size = 320): Promise<string> {
  return QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: level(text), color: { dark: "#050505", light: "#ffffff" } });
}
