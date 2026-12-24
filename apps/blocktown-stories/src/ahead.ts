import type { FilmJob, Running } from './export';
import { drawsInSoftware } from './graphics';

/** What makes two files the same: the story itself, and how it is drawn. */
const same = (a: FilmJob, b: FilmJob) => a.story === b.story && a.captionStyle === b.captionStyle && a.watermark === b.watermark && a.width === b.width && a.bitrate === b.bitrate;

/**
 * Makes the file while the video is being watched, so Export finds it done or
 * well on its way. Only where that costs the person nothing: on a computer with
 * a graphics card, once the preview runs smoothly, and not when it stops doing so.
 */
export class Ahead {
  private now: { job: FilmJob; run: Running } | null = null;
  private givenUp: FilmJob['story'] | null = null;
  private since = 0;
  private frames = 0;
  private slow = 0;

  /** Called for every picture of the preview. */
  frame(start: () => { job: FilmJob; run: Running } | null, story: FilmJob['story'], at = performance.now()) {
    this.frames++;
    const seconds = (at - this.since) / 1000;
    if (seconds < 1) return;
    const rate = this.frames / seconds;
    this.since = at;
    this.frames = 0;
    if (seconds > 2) return; // the first picture, or the page was hidden
    if (this.now) {
      this.slow = rate < 24 ? this.slow + 1 : 0;
      if (this.slow >= 2) { this.drop(); this.givenUp = story; }
    } else if (rate >= 40 && this.givenUp !== story && navigator.hardwareConcurrency >= 4 && !matchMedia('(pointer: coarse)').matches && !drawsInSoftware()) {
      this.slow = 0;
      const begun = start();
      if (!begun) return;
      this.now = begun;
      // If it fails nobody has to know: Export then makes the file the usual way.
      begun.run.result.catch(() => { if (this.now === begun) { this.now = null; this.givenUp = story; } });
    }
  }

  /** The work so far, if it is for exactly this file. From then on it belongs to whoever asked. */
  take(job: FilmJob): Running | null {
    const found = this.now;
    if (found && same(found.job, job)) { this.now = null; return found.run; }
    this.drop();
    return null;
  }

  /** Lets go of the work unless it is still for the file that would be made now. */
  keepOnly(wanted: () => FilmJob | null) {
    if (!this.now) return;
    const job = wanted();
    if (!job || !same(this.now.job, job)) this.drop();
  }

  drop() {
    const found = this.now;
    this.now = null;
    found?.run.cancel();
  }
}
