// Saving a text file the app made (chat export, backup). The Android app can't download from a page, so it saves natively.
import { t } from "./i18n";

export function saveText(name: string, text: string): void {
  const native = (window as { AuroraFilesNative?: { save(n: string, s: string): void } }).AuroraFilesNative;
  if (native) return native.save(name, text);
  if (navigator.userAgent.includes("AuroraChatAndroid")) throw Error(t("Update the Nuron app to save files, or open Nuron in your browser."));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
