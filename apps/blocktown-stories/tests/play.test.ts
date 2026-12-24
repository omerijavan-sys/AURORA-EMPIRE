import { describe, expect, it } from 'vitest';
import { EXAMPLE_SCRIPT } from '../shared/example';
import { checkPlay, isDialogue, mendPlay, passes, playFrom, problemsOf, directPlay, textOf } from '../shared/play';
import { REGULARS, newSeries, peopleOf } from '../shared/series';
import { THINGS, actionIn, effectFor, thingsIn } from '../shared/things';
import { estimateWords } from '../shared/text';
import { sceneTimes } from '../shared/timeline';
import { unseenIn } from '../shared/words';
import { CAST_VOICES, isCastVoice } from '../shared/voices';
import { markX } from '../src/engine/blocking';
import { checkCuts } from '../src/engine/cinema';
import { editTalk, planTalk } from '../src/engine/talk';

const REGULAR = peopleOf(newSeries('x', 'x', false, 's', 0));
const example = () => playFrom(EXAMPLE_SCRIPT, REGULAR, 'nose');
const words = (line: string) => unseenIn(line, ['Leo', 'Mia']).map((x) => x.word);
/** The example with one line changed: what the checker says about it. */
const with_ = (n: number, line: string) => problemsOf(checkPlay(playFrom(EXAMPLE_SCRIPT.split('\n').map((l, i) => (i === n ? line : l)).join('\n'), REGULAR, 'nose')));

describe('script checker', () => {
  it('passes the example, which is all dialogue, 35 to 45 seconds long', () => {
    const log = checkPlay(example());
    expect(problemsOf(log)).toEqual([]);
    expect(passes(log)).toBe(true);
    expect(isDialogue(EXAMPLE_SCRIPT)).toBe(true);
    expect(isDialogue('In this town lies come true. I lied to Mia.')).toBe(false);
  });
  it('bans the poetry of the last video', () => {
    for (const line of ['My hands are full of rules', 'minus one bite of honesty plus a nervous glance', 'A tiny jam of menus', 'My guilt is loud today', 'The chaos is here']) expect(with_(5, `Leo: ${line}.`).join(), line).toMatch(/^Line 6/);
  });
  it('rejects what a camera cannot show', () => {
    expect(words('Get in the truck!')).toEqual(['truck']);
    expect(words('Then pay me one tractor.')).toEqual(['tractor']);
    expect(words('Who took my last croissant from the bakery?')).toEqual([]);
    expect(with_(7, 'Leo: I never touched that helicopter!').join()).toMatch(/Line 8: .*helicopter/);
  });
  it('rejects long lines, no hook, no question and too much narration', () => {
    expect(with_(4, 'Mia: I really think that your nose is on my very big cake now.').join()).toMatch(/Line 5/);
    expect(with_(16, 'Grumble: Now everybody is happy.').join()).toMatch(/cliffhanger question/);
    expect(problemsOf(checkPlay(playFrom(EXAMPLE_SCRIPT.replace(/^(Leo|Mia):/gm, 'Narrator:'), REGULAR, 'nose'))).join()).toMatch(/said by characters[\s\S]*Nobody on screen talks/);
  });
  it('mends a script that stays wrong', () => {
    const bad = playFrom(EXAMPLE_SCRIPT.replace('It just wants to say hello.', 'My guilt is loud.').replace('Who is poking me with a nose?', 'Everything went back to normal.'), REGULAR, 'nose');
    expect(problemsOf(checkPlay(mendPlay(bad))).filter((x) => !/seconds long/.test(x))).toEqual([]);
  });
});

describe('things and actions', () => {
  it('has every thing that was missing', () => {
    for (const w of ['mailbox', 'croissant', 'pizza', 'bike', 'ball', 'feather', 'phone', 'money', 'book', 'notes', 'door', 'trash can', 'sign', 'gift box', 'key', 'crown', 'sunglasses']) expect(thingsIn(`Look at the ${w}!`), w).toHaveLength(1);
    expect(Object.keys(THINGS).length).toBeGreaterThan(17);
  });
  it('does what the line says', () => {
    expect(actionIn('I borrow the bike.', 'bike')).toBe('ride');
    expect(actionIn('I toss the ball.', 'ball')).toBe('throw');
    expect(actionIn('I eat the croissant!', 'croissant')).toBe('eat');
    expect(actionIn('I open the gift.', 'gift')).toBe('open');
  });
  it('knows what a rule looks like', () => {
    expect(['lying makes your nose grow', 'every wish makes you smaller', 'Everyone can hear your thoughts'].map((r) => effectFor(r))).toEqual(['nose', 'tiny', 'bubble']);
  });
});

describe('from lines to pictures', () => {
  const { shots, times, plans, cuts } = (() => {
    const play = example(), s = directPlay(play, 'x'), script = s.scenes.map((x) => x.text).join(' ');
    const w = estimateWords(script, 40), t = sceneTimes(s, w, 40), p = planTalk(s, t);
    return { shots: s, times: t, plans: p, cuts: editTalk(s, t, p, w) };
  })();
  it('shows every thing that is named, in the scene that names it', () => {
    for (const s of shots.scenes) for (const k of thingsIn(s.text)) expect((s.things ?? []).map((t) => t.kind), s.text).toContain(k);
  });
  it('makes the rule bigger each time', () => {
    const strikes = shots.scenes.flatMap((s) => (s.strike?.who === 'hero' ? [s.strike] : []));
    expect(strikes.length).toBeGreaterThanOrEqual(3);
    strikes.forEach((s, i) => { expect(s.to).toBeGreaterThan(s.from); if (i) expect(s.to).toBeGreaterThan(strikes[i - 1].to); });
    // At once in the hook: that is the shock.
    expect(plans[0].talk!.strikeAt! - times[0].start).toBeLessThan(0.6);
  });
  it('lets people stand still while they talk, apart from each other, and face each other', () => {
    plans.forEach((p, i) => {
      const all = [p.hero, ...p.others], t = (times[i].start + times[i].end) / 2;
      const doer = all.find((m) => m.id === p.talk!.doer)!, other = all.find((m) => m.id === p.talk!.listener);
      if (shots.scenes[i].speaker && doer.gait === 'stand' && other) expect(Math.sign(markX(p, other, t) - markX(p, doer, t)), shots.scenes[i].text).toBe(other.gait === 'stand' ? doer.facing : Math.sign(markX(p, other, t) - markX(p, doer, t)));
      for (const a of all) for (const b of all) if (a !== b && a.gait === 'stand' && b.gait === 'stand') expect(Math.abs(markX(p, a, t) - markX(p, b, t)), `${shots.scenes[i].text}: ${a.id} ${b.id}`).toBeGreaterThan(1.9);
    });
  });
  it('ends on both rivals for a second and a half', () => {
    expect(cuts.at(-1)!.type).toBe('finale');
    expect(cuts.at(-1)!.end - cuts.at(-1)!.start).toBeGreaterThanOrEqual(1.5);
    expect(shots.talk!.ending).toBe('Part 2?');
    expect(checkCuts(cuts, cuts.map(() => false)).rules.filter((r) => !r.ok)).toEqual([]);
  });
  it('gives everybody a voice of their own', () => {
    const { people } = example();
    expect(new Set(people.map((p) => p.voice)).size).toBe(people.length);
    for (const c of REGULARS) expect(!c.voice || isCastVoice(c.voice)).toBeTruthy();
    expect(Object.keys(CAST_VOICES).length).toBeGreaterThan(5);
  });
  it('writes and reads the same script', () => {
    expect(textOf(playFrom(textOf(example().lines), REGULAR, 'nose').lines)).toBe(textOf(example().lines));
  });
});
