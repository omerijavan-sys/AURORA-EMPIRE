// A page for tests/frames.mjs: draws any moment of a story without recording it.
import { normalizeShotList } from '../../shared/shotlist';
import { estimateDuration, estimateWords } from '../../shared/text';
import { buildStory } from '../../src/player';
import { Stage } from '../../src/engine/stage';

const stage = new Stage(document.querySelector('canvas')!, 0.6667);
Object.assign(window, {
  /** Loads a shot list and returns the plan of every scene. */
  loadStory(raw: { scenes: Array<{ text: string }> }) {
    const beats = raw.scenes.map((s) => s.text);
    const script = beats.join(' ');
    const seconds = estimateDuration(script);
    const story = buildStory(normalizeShotList(raw, beats), estimateWords(script, seconds), seconds);
    stage.load(story);
    return story.times.map(({ start, end }) => ({ start, end, shot: stage.planAt(start + 0.01).shot, gait: stage.planAt(start + 0.01).gait }));
  },
  draw(t: number) {
    stage.render(t);
    return stage.target.toDataURL('image/jpeg', 0.92);
  },
});
/** Biggest camera move between two frames inside any scene, in units. */
Object.assign(window, {
  roughest(plan: Array<{ start: number; end: number }>) {
    return plan.map(({ start, end }) => {
      let worst = 0;
      let last: number[] | null = null;
      for (let t = start + 0.001; t < end; t += 1 / 30) {
        const at = stage.lens(t);
        if (last) worst = Math.max(worst, Math.hypot(...at.map((x, k) => x - last![k])));
        last = at;
      }
      return Number(worst.toFixed(2));
    });
  },
});
document.title = 'ready';
