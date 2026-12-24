import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/graphics', () => ({ drawsInSoftware: () => software }));
import { Ahead } from '../src/ahead';
let software = false, coarse = false, cores = 8;
const story = {} as any, other = {} as any;
const job = (extra = {}) => ({ story, captionStyle: 'yellow', watermark: '', width: 720, bitrate: 5, sound: {}, ...extra }) as any;

/** Plays `seconds` of preview at `fps`. */
function player(ahead: Ahead) {
  let now = 1000;
  const runs: any[] = [];
  const begin = () => { let fail!: (e: Error) => void; const result = new Promise((_, no) => { fail = no; }); const run = { result, cancel: vi.fn(), adopt: vi.fn(), fail }; runs.push(run); return { job: job(), run } as any; };
  return { runs, play: (seconds: number, fps: number, of = story) => { for (let i = 0; i < seconds * fps; i++) ahead.frame(begin, of, (now += 1000 / fps)); } };
}
beforeEach(() => {
  software = coarse = false; cores = 8;
  vi.stubGlobal('navigator', { get hardwareConcurrency() { return cores; } });
  vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
});

describe('making the file while the video plays', () => {
  it('starts once, when the preview runs smoothly, and hands the work to the same export', () => {
    const a = new Ahead(), p = player(a);
    p.play(6, 60);
    expect(p.runs.length).toBe(1);
    expect(a.take(job())).toBe(p.runs[0]);
    expect(p.runs[0].cancel).not.toHaveBeenCalled();
    expect(a.take(job())).toBeNull();
  });
  it('never starts on a phone, a small computer, without a graphics card, or when the preview is not smooth', () => {
    const tries: Array<() => void> = [() => { coarse = true; }, () => { cores = 2; }, () => { software = true; }];
    for (const set of tries) { software = coarse = false; cores = 8; set(); const p = player(new Ahead()); p.play(5, 60); expect(p.runs.length).toBe(0); }
    software = coarse = false; cores = 8;
    const p = player(new Ahead()); p.play(8, 30); expect(p.runs.length).toBe(0);
  });
  it('gives way when the preview starts to stutter, and stays away for that video', () => {
    const a = new Ahead(), p = player(a);
    p.play(4, 60); p.play(4, 15);
    expect(p.runs[0].cancel).toHaveBeenCalled();
    p.play(5, 60); expect(p.runs.length).toBe(1);
    p.play(5, 60, other); expect(p.runs.length).toBe(2);
  });
  it('throws the work away when anything about the file changes', () => {
    for (const change of [{ captionStyle: 'white' }, { width: 1080 }, { watermark: 'x' }, { story: other }]) {
      const a = new Ahead(), p = player(a); p.play(4, 60);
      expect(a.take(job(change))).toBeNull();
      expect(p.runs[0].cancel).toHaveBeenCalled();
    }
    const a = new Ahead(), p = player(a); p.play(4, 60);
    a.keepOnly(() => job()); expect(p.runs[0].cancel).not.toHaveBeenCalled();
    a.keepOnly(() => null); expect(p.runs[0].cancel).toHaveBeenCalled();
  });
  it('says nothing when it fails: Export starts afresh', async () => {
    const a = new Ahead(), p = player(a); p.play(4, 60);
    p.runs[0].fail(new Error('no')); await new Promise((r) => setTimeout(r));
    expect(a.take(job())).toBeNull();
  });
});
