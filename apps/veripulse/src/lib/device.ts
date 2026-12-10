import type { DeviceInfo } from "./crypto";

interface NavigatorUAData {
  platform?: string;
}

/** Metadata about the capturing device that gets signed into every receipt. */
export function readDeviceInfo(): DeviceInfo {
  const nav = navigator as Navigator & { userAgentData?: NavigatorUAData };
  return {
    userAgent: nav.userAgent,
    language: nav.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: nav.userAgentData?.platform || nav.platform || "unknown",
  };
}

export function cryptoAvailable(): boolean {
  return typeof window !== "undefined" && window.isSecureContext && Boolean(globalThis.crypto?.subtle);
}
