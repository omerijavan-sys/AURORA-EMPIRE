import { toPng } from 'html-to-image';
import type { Options } from 'html-to-image/lib/types';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const FRAME_W = 360;
export const FRAME_H = 640;
export const OBSIDIAN = '#050508';

export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

/** Bridge injected by the Prime Store Android app (WebView build). Absent on web and in Capacitor. */
interface AndroidBridge {
  shareImage(base64: string): boolean;
  saveImage(base64: string): string;
  copy(text: string): boolean;
}
const androidBridge = (): AndroidBridge | null => {
  const b = (window as unknown as { VibeLabNative?: AndroidBridge }).VibeLabNative;
  return b && typeof b.shareImage === 'function' ? b : null;
};

const isCoarsePointer = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const isSafari = (): boolean => /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

/**
 * Render a 9:16 card to a PNG data URL at 2x. Solid obsidian + gradient backgrounds are always
 * enforced, and CSS animations are frozen so keyframe start-states never leak into the image.
 */
export async function renderCardDataUrl(node: HTMLElement): Promise<string> {
  node.classList.add('no-anim');
  try {
    const opts: Options = {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: OBSIDIAN,
      width: FRAME_W,
      height: FRAME_H,
      style: { transform: 'none', margin: '0' },
    };
    if (isSafari()) await toPng(node, opts).catch(() => undefined); // Safari paints blank on first pass
    return await toPng(node, opts);
  } finally {
    node.classList.remove('no-anim');
  }
}

function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Smart export:
 *  1. Prime Store Android app -> native share sheet via the app bridge.
 *  2. Capacitor native        -> write PNG to Directory.Cache, open the share sheet.
 *  3. Web                     -> navigator.share() with the file (touch devices), else PNG download.
 */
export async function exportCard(node: HTMLElement, baseName: string, shareText: string): Promise<ExportResult> {
  const dataUrl = await renderCardDataUrl(node);
  const base64 = dataUrl.split(',')[1] ?? '';
  const filename = `${baseName}.png`;

  const bridge = androidBridge();
  if (bridge) {
    if (bridge.shareImage(base64)) return 'shared';
    bridge.saveImage(base64);
    return 'downloaded';
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const written = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
      await Share.share({ title: 'VIBE LAB X', text: shareText, url: written.uri, dialogTitle: 'Share your card' });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/cancel/i.test(msg)) return 'cancelled';
      // fall through to the web fallbacks
    }
  }

  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], filename, { type: 'image/png' });
  if (
    isCoarsePointer() &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: 'VIBE LAB X', text: shareText });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    }
  }
  downloadDataUrl(dataUrl, filename);
  return 'downloaded';
}

export async function copyLink(link: string): Promise<boolean> {
  const bridge = androidBridge();
  if (bridge) {
    try {
      if (bridge.copy(link)) return true;
    } catch {
      /* fall back below */
    }
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(link);
      return true;
    }
  } catch {
    /* fall back below */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = link;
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
