import { NoEncoder, Stopped, makeFilm, type FilmFile, type FilmJob } from './film';
import type { FromWorker } from './film.worker';

export { NoEncoder, Stopped } from './film';
export type { FilmFile, FilmJob } from './film';
export { fileName } from './name';

export interface Progress { done: number; total: number; /** Seconds, or null until the pace is known. */ left: number | null }
export interface Running { result: Promise<FilmFile & { blob: Blob; where: 'worker' | 'page' }>; cancel: () => void; /** For work begun quietly: from now on somebody waits for it. */ adopt: (onProgress: (p: Progress) => void) => void }

/** Works out the time left from recent progress. Time spent suspended is not counted as slow drawing. */
export function pace() {
  let active = 0, last = 0, seen = 0;
  const marks: Array<[number, number]> = [];
  return (done: number, total: number, now: number): number | null => {
    if (last) active += Math.min(3000, now - last);
    last = now;
    if (done < seen) return null;
    seen = done;
    marks.push([active, done]);
    while (marks.length > 2 && active - marks[0][0] > 20_000) marks.shift();
    const [t0, d0] = marks[0];
    if (active < 3000 || done - d0 < 3) return null;
    return ((active - t0) / 1000 / (done - d0)) * (total - done);
  };
}

/** Starts the export. It needs neither the preview nor a visible page. With `quiet` nobody has asked for it yet, so it holds nothing up. */
export function startExport(job: FilmJob, onProgress: (p: Progress) => void, quiet = false): Running {
  const estimate = pace();
  let most = 0;
  let stop: (reason: Error) => void = () => undefined;
  let cancelled = false;
  let last: Progress | null = null;
  const report = (done: number, total: number) => {
    // After going back to redo a block the bar waits instead of running backwards.
    most = Math.max(most, done);
    onProgress((last = { done: most, total, left: estimate(done, total, performance.now()) }));
  };

  const inWorker = () => new Promise<FilmFile>((resolve, reject) => {
    const worker = new Worker(new URL('./film.worker.ts', import.meta.url), { type: 'module' });
    const end = () => worker.terminate(); // frees all of its memory, graphics included
    stop = (reason) => { end(); reject(reason); };
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'progress') return report(data.done, data.total);
      end();
      if (data.type === 'done') return resolve(data.file);
      reject(data.reason === 'encoder' ? new NoEncoder(data.message) : Object.assign(new Error(data.message), { early: data.reason === 'graphics' || most === 0 }));
    };
    worker.onerror = (e) => { end(); reject(Object.assign(new Error(e.message || 'The background export could not start.'), { early: most === 0 })); };
    // A copy: the sound may be needed again.
    worker.postMessage(job);
  });
  const onPage = () => {
    most = 0;
    let halted = false;
    stop = () => { halted = true; };
    const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    return makeFilm(job, canvas, { onProgress: report, stopped: () => halted });
  };

  const run = async () => {
    try {
      if (typeof Worker === 'undefined') throw Object.assign(new Error('No workers.'), { early: true });
      return { ...(await inWorker()), where: 'worker' as const };
    } catch (e) {
      if (cancelled || quiet || !(e as { early?: boolean }).early) throw e;
      console.warn(`Export: working on the page instead. ${(e as Error).message}`);
      return { ...(await onPage()), where: 'page' as const };
    }
  };

  const work = run();
  const result = (quiet ? work : keepAwake(work)).then((file) => {
    const blob = new Blob([file.buffer], { type: file.mime });
    if (!blob.size) throw new Error('The finished file was empty. Please export again.');
    return { ...file, blob };
  });
  return {
    result,
    cancel: () => { cancelled = true; stop(new Stopped()); },
    adopt: (listener) => {
      if (quiet) keepAwake(work).catch(() => undefined);
      quiet = false;
      onProgress = listener;
      if (last) listener(last);
    },
  };
}

/** Asks the browser not to dim the screen, freeze the tab or close it by accident while `work` goes on. All optional. */
async function keepAwake<T>(work: Promise<T>): Promise<T> {
  const held: { lock?: WakeLockSentinel | null } = {};
  let over = false;
  const wake = async () => {
    if (document.hidden || over) return;
    // The lock ends whenever the page is hidden, so take it again on return.
    held.lock = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
    if (over) void held.lock?.release();
  };
  const leaving = (e: BeforeUnloadEvent) => { e.preventDefault(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('beforeunload', leaving);
  void wake();
  // Browsers do not put a hidden page to sleep while it holds a named lock.
  void navigator.locks?.request(`blocktown-export-${performance.now()}`, () => work.then(() => undefined, () => undefined)).catch(() => undefined);
  try {
    return await work;
  } finally {
    over = true;
    document.removeEventListener('visibilitychange', wake);
    removeEventListener('beforeunload', leaving);
    void held.lock?.release().catch(() => undefined);
  }
}

