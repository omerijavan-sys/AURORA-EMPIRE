import { Capacitor } from '@capacitor/core';

/** Browser: download the file. Android app: save to cache and open the share sheet (WebViews cannot download blobs). */
export async function saveBlob(blob: Blob, filename: string, title = 'PrimePass'): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const data = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).split(',')[1]);
      r.onerror = () => rej(r.error ?? new Error('Could not read file'));
      r.readAsDataURL(blob);
    });
    const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
    try {
      await Share.share({ title, files: [uri], dialogTitle: 'Save or share' });
    } catch (e) {
      if (!/cancel/i.test((e as Error).message)) throw e; // closing the share sheet is not an error
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** In the Android app: open web links in the system browser and keep same-app links inside the app. */
export function installNativeLinkHandling(): void {
  if (!Capacitor.isNativePlatform()) return;
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest('a[href]') as HTMLAnchorElement | null;
    if (!a || a.hasAttribute('download')) return;
    let u: URL;
    try { u = new URL(a.href); } catch { return; }
    if (u.origin === location.origin) {
      if (a.target === '_blank') { e.preventDefault(); location.href = a.href; }
      return;
    }
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      e.preventDefault();
      import('@capacitor/browser').then(({ Browser }) => Browser.open({ url: a.href }));
    }
  });
}
