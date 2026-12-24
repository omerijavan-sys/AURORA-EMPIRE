/** Makes the film away from the page: it keeps going when the tab is hidden and never slows the page down. */
import cyrillic from '@fontsource/nunito/files/nunito-cyrillic-900-normal.woff2?url';
import latin from '@fontsource/nunito/files/nunito-latin-900-normal.woff2?url';
import latinExt from '@fontsource/nunito/files/nunito-latin-ext-900-normal.woff2?url';
import vietnamese from '@fontsource/nunito/files/nunito-vietnamese-900-normal.woff2?url';
import { NoEncoder, makeFilm, type FilmFile, type FilmJob } from './film';

export type FromWorker =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; file: FilmFile }
  | { type: 'failed'; message: string; reason: 'encoder' | 'graphics' | 'other' };

const scope = self as unknown as { fonts: FontFaceSet; postMessage: (m: FromWorker, transfer?: Transferable[]) => void; onmessage: ((e: MessageEvent<FilmJob>) => void) | null };

/** A worker does not see the page's fonts. */
async function loadFonts() {
  const faces: Array<[string, string]> = [
    [latin, 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF'],
    [latinExt, 'U+0100-02BA, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0'], [cyrillic, 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116'], [vietnamese, 'U+1EA0-1EF9'],
  ];
  await Promise.all(faces.map(async ([url, unicodeRange]) => {
    const face = new FontFace('Nunito', `url(${new URL(url, self.location.href).href})`, { weight: '600 900', unicodeRange });
    scope.fonts.add(await face.load());
  }));
}

/** Checked first, so a browser without this fails before any work is done. */
function hasGraphics() {
  try { return !!new OffscreenCanvas(8, 8).getContext('webgl2') && !!new OffscreenCanvas(8, 8).getContext('2d'); } catch { return false; }
}

scope.onmessage = async ({ data }) => {
  try {
    if (!hasGraphics()) return scope.postMessage({ type: 'failed', message: 'No 3D graphics in the background here.', reason: 'graphics' });
    await loadFonts().catch(() => undefined);
    let told = 0;
    const file = await makeFilm(data, (w, h) => new OffscreenCanvas(w, h), {
      stopped: () => false, // stopping ends the worker
      onProgress: (done, total) => {
        const now = Date.now();
        if (now - told < 120 && done < total) return;
        told = now;
        scope.postMessage({ type: 'progress', done, total });
      },
    });
    scope.postMessage({ type: 'done', file }, [file.buffer]);
  } catch (e) {
    scope.postMessage({ type: 'failed', message: (e as Error).message, reason: e instanceof NoEncoder ? 'encoder' : 'other' });
  }
};
