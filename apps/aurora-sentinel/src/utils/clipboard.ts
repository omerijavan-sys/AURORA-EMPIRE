/** Bridge injected by the Prime Store Android app. Absent on the web. */
interface Bridge {
  copy(text: string): boolean;
  shareText(text: string): void;
}
export const nativeBridge = (): Bridge | null => {
  const b = (window as unknown as { SentinelNative?: Bridge }).SentinelNative;
  return b && typeof b.copy === 'function' ? b : null;
};

export async function copyText(text: string): Promise<boolean> {
  const b = nativeBridge();
  if (b) {
    try {
      if (b.copy(text)) return true;
    } catch {
      /* fall through */
    }
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function shareText(text: string): Promise<boolean> {
  const b = nativeBridge();
  if (b) {
    b.shareText(text);
    return true;
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Aurora Sentinel remediation prompt', text });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
