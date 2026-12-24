import { afterEach, describe, expect, it, vi } from 'vitest';
import { FORMATS, REST, nextIdea, type Idea } from '../shared/ideas';
import {
  addEpisode, applyBible, briefFor, checkDraft, countOut, editEpisode, mendDraft, names, newSeries, pickDistrict, readBrief, scriptOf, settingOf, singleBrief, tidyDraft, titleOf, withoutLast,
  type Draft, type Series,
} from '../shared/series';
import { directOffline } from '../shared/director';
import { normalizeShotList } from '../shared/shotlist';
import { splitBeats, splitWords } from '../shared/text';
import { alignWords, sceneTimes, wordAt } from '../shared/timeline';
import type { Word } from '../shared/types';
import drafts from './fixtures/drafts.json';
import { resetModels, writeEpisode } from '../server/groq';
import { synthesize } from '../server/tts';
import { fileName, pace } from '../src/export';
import { captionSize, captionText } from '../src/engine/overlay';
import { loadDraft, loadSeries, onStorageTrouble, saveDraft, saveSeries } from '../src/store';

const [one, two] = drafts as unknown as [Draft, Draft];
const start = () => newSeries('every lie you tell comes true for one day', 'lie', false, 's1', 0);
const grow = (s: Series, d: Draft) => addEpisode(s, d, { ...briefFor(s, pickDistrict(s.episodes.map((e) => e.district))), returning: s.episodes.length ? 'Jax' : 'Mr. Shine' }, 1000 + s.episodes.length);
const reply = (d: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(d) } }] }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); resetModels(); });

describe('idea bank', () => {
  it('has the ten formats asked for and rests each idea for ten turns', () => {
    for (const id of ['thoughts', 'stat', 'lie', 'monster', 'swap', 'money', 'freeze', 'loop', 'secret', 'rich']) expect(FORMATS.some((f) => f.id === id), id).toBe(true);
    const history: Idea[] = [];
    let seed = 7;
    for (let i = 0; i < 300; i++) {
      const next = nextIdea(history, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
      expect(history.slice(-REST).some((x) => x.format === next.format || x.premise === next.premise)).toBe(false);
      history.push(next);
    }
    expect(new Set(history.map((x) => x.premise)).size).toBe(FORMATS.flatMap((f) => f.premises).length);
  });
});

describe('series', () => {
  it('starts with the five regulars, each with a character of their own', () => {
    const roles = start().cast.map((c) => `${c.name} ${c.role} ${c.look.creatureType}`).join('; ');
    for (const who of [/grandma/i, /mewing guy/, /bald teacher/, /girl/, /monster/]) expect(roles).toMatch(who);
    for (const c of start().cast) expect(c.personality.length > 10 && c.relationship.length > 10).toBe(true);
  });
  it('remembers everything a part changes', () => {
    const s = grow(start(), one);
    const e = s.episodes[0];
    expect(e.title).toBe('Part 1: My Lie Made Jax Float 👅');
    expect(s.title).toBe('Lies Come True');
    expect(s.cast.find((c) => c.name === 'Mr. Shine')!.relationship).toMatch(/use my lies/);
    expect(s.cast.at(-1)).toMatchObject({ name: 'Bloop', since: 1 });
    expect(e.featured).toEqual(expect.arrayContaining(['jax', 'shine', 'pearl', 'grumble', e.newcomer]));
  });
  it('briefs the next part with the past, the cliffhanger and the people', () => {
    const s = grow(start(), one), b = briefFor(s, 'market');
    expect(b).toMatchObject({ mode: 'next', part: 2, district: 'market', heroName: 'Leo' });
    expect(b.past[0]).toMatchObject({ cliffhanger: one.cliffhanger, summary: one.summary, changes: one.changes, joke: one.joke });
    expect(b.cast.find((c) => c.name === 'Mr. Shine')!.relationship).toMatch(/use my lies/);
    expect(b.returning && s.episodes[0].script).toContain(b.returning!.split(' ').at(-1));
    expect(readBrief(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });
  it('accepts a part that continues, and names what is wrong with one that does not', () => {
    const s = grow(start(), one), b = { ...briefFor(s, 'market'), returning: 'Grandma Pearl' };
    expect(checkDraft(two, b)).toEqual([]);
    const lost: Draft = { ...two, hook: 'In this town, dogs can drive.', problem: 'A blue bus stood in the garden and nobody wanted it there at all.', cliffhanger: 'In the end everything went back to normal.', question: 'Follow for more.', newcomer: { ...two.newcomer!, name: 'Mia' } };
    const wrong = checkDraft(lost, b).join('\n');
    for (const about of [/In this town/, /last cliffhanger/, /Do not resolve/, /ends with "\?"/, /never met/]) expect(wrong).toMatch(about);
    const silent = checkDraft({ ...two, twist: 'Jax said, "I know everything about your lies, all of them."' }, b).join();
    expect(silent).toMatch(/Jax never speaks/);
  });
  it('mends what the writer keeps getting wrong', () => {
    const s = grow(start(), one), b = { ...briefFor(s, 'market'), returning: 'Mia' };
    const bad: Draft = { ...two, hook: 'In this town, everyone lies before breakfast.', problem: 'A blue bus stood in the garden and nobody wanted it there at all.', cliffhanger: 'And everything went back to normal.', question: 'Follow for more.', newcomer: { ...two.newcomer!, name: 'Zed' } };
    const good = mendDraft(bad, b);
    expect(checkDraft(good, b)).toEqual([]);
    expect(scriptOf(good)).toMatch(/Mia/);
    expect(scriptOf(good)).toMatch(/Zed/);
  });
  it('visits every district before one comes back, and brings somebody back each time', () => {
    let s = start();
    for (let i = 0; i < 7; i++) s = grow(s, { ...two, newcomer: { ...two.newcomer!, name: `Newbie${i}` } });
    expect(new Set(s.episodes.map((e) => e.district)).size).toBe(7);
    expect(s.episodes.map((e) => e.part)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('carries a number from one part to the next', () => {
    let s = newSeries('you pay a dollar for every word you say', 'money', true, 's2', 0);
    const b = briefFor(s, 'town');
    expect(b.counter).toMatchObject({ icon: '$', value: 100 });
    s = addEpisode(s, { ...one, escalation1: 'I said hello to Bloop, minus twenty dollars. Then he paid me back, plus five dollars, and I cried.' }, b, 1);
    expect(s.episodes[0].end!.value).toBe(85);
    expect(briefFor(s, 'park').counter!.value).toBe(85);
    expect(countOut('I got plus one thousand dollars.', b.counter!).value).toBe(1100);
  });
  it('puts the same people on screen, in the right place', () => {
    let s = newSeries('you pay a dollar for every word you say', 'money', true, 's2', 0);
    s = addEpisode(s, { ...one, escalation2: 'Grumble roared, minus ten dollars. Then Jax rose above the roofs, minus thirty dollars, and everybody pointed at him.' }, { ...briefFor(s, 'richArea'), returning: 'Jax' }, 1);
    const e = s.episodes[0], beats = splitBeats(e.script);
    expect(settingOf(s, e).cast.map((c) => c.name)).toContain('Jax');
    // The director changed the looks, forgot the monster and named people its own way.
    const raw = { characters: [{ id: 'hero', name: 'Leo' }, { id: 'jax', name: 'Jax', shirtColor: '#00ff00', hairStyle: 'long' }, { id: 't', name: 'Teacher Shine', shirtColor: '#ff0000' }], scenes: beats.map((text) => ({ text, location: 'park', actors: [{ id: 'hero' }, { id: 't' }] })) };
    const shots = applyBible(normalizeShotList(raw, beats), s, e);
    const by = (id: string) => shots.characters.find((c) => c.id === id)!;
    for (const id of ['jax', 'shine', 'grumble']) expect(by(id)).toMatchObject(s.cast.find((c) => c.id === id)!.look);
    expect(shots.characters.filter((c) => /shine/i.test(c.name))).toHaveLength(1);
    expect(by('hero').stat).toMatchObject({ icon: '$', value: 100 });
    shots.scenes.forEach((scene) => {
      for (const c of s.cast) if (names(scene.text, c.name)) expect(scene.actors.map((a) => a.id), scene.text).toContain(c.id);
      for (const a of scene.actors) expect(shots.characters.some((c) => c.id === a.id)).toBe(true);
    });
    expect(shots.scenes[0].location).toBe('richArea');
    expect(shots.scenes.flatMap((x) => x.actors).reduce((n, a) => n + (a.statDelta ?? 0), 100)).toBe(e.end!.value);
    expect(shots.scenes.map((x) => x.text).join(' ')).toBe(splitWords(e.script).join(' '));
  });
  it('writes a part again without leaving traces of the old one', () => {
    const a = grow(start(), one), b = withoutLast(grow(a, two));
    expect(b.episodes).toEqual(a.episodes);
    expect(b.cast.map((c) => c.id)).toEqual(a.cast.map((c) => c.id));
    const edited = editEpisode(a, 1, 'Only Mia was there. She laughed at me.');
    expect(edited.episodes[0].featured).toEqual(['mia']);
  });
  it('gives clean titles and tidy speech', () => {
    expect(titleOf({ title: 'Episode 4 - Grandma Saw My Thoughts.', emoji: '' }, 3)).toBe('Part 3: Grandma Saw My Thoughts 😱');
    expect(tidyDraft({ ...one, twist: "He said, 'Bread? Bread?' and it's Mia's fault", problem: 'She said, "Mia: You are loud"' })).toMatchObject({ twist: 'He said, "Bread? Bread?" and it\'s Mia\'s fault.', problem: 'She said, "You are loud".' });
  });
});

describe('episode writer', () => {
  it('tells the writer what happened, checks the answer and asks again', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    const s = grow(start(), one), b = { ...briefFor(s, 'market'), returning: 'Jax' };
    const sent: any[] = [];
    const answers = [{ ...two, question: 'Follow for more.' }, two];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { sent.push(JSON.parse(init.body as string)); return reply(answers[sent.length - 1]); }));
    const { draft, mended } = await writeEpisode(b);
    expect(draft.question).toBe(two.question);
    expect(mended).toEqual([]);
    const prompt = sent[0].messages[1].content as string;
    for (const part of [one.cliffhanger, one.summary, one.changes, one.joke, 'use my lies', 'Jax MUST be in this part', 'the food market', 'every lie you tell comes true']) expect(prompt).toContain(part);
    expect(sent[1].messages.at(-1).content).toMatch(/must be a question/);
  });
  it('survives broken JSON and never returns less than a whole story', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async () => { n++; const text = JSON.stringify(two); return n === 1 ? new Response(JSON.stringify({ choices: [{ message: { content: 'Sorry, no.' } }] })) : new Response(JSON.stringify({ choices: [{ message: { content: `\`\`\`json\n${text.slice(0, -1)},}` } }] })); }));
    const { draft } = await writeEpisode({ ...briefFor(grow(start(), one), 'market'), returning: 'Jax' });
    expect(splitWords(scriptOf(draft)).length).toBeGreaterThan(95);
    vi.stubGlobal('fetch', vi.fn(async () => reply({ hook: 'Hi.' })));
    await expect(writeEpisode(singleBrief('dogs can talk', false, 'town', 'Leo'))).rejects.toThrow(/try again/);
  });
});

describe('sound and captions stay together', () => {
  const say = (text: string, gap = 0.4): Word[] => text.split(' ').map((w, i) => ({ text: w, start: i * gap, end: i * gap + gap * 0.8 }));
  it('finds each word although the voice counts differently', () => {
    const script = 'I paid $1,200 at 9:30. My ice-cream truck - yes, mine - left. "No way," said Mr. Shine. The end came fast.';
    const spoken = say('I paid 1 200 dollars at 9 30 My ice cream truck yes mine left No way said Mr. Shine The end came fast');
    const words = alignWords(script, spoken), texts = splitWords(script);
    expect(words.map((w) => w.text)).toEqual(texts);
    const at = (list: Word[], w: string) => list.find((x) => x.text.replace(/\W/g, '').toLowerCase() === w)!.start;
    for (const w of ['truck', 'yes', 'left', 'way', 'shine', 'fast']) expect(at(words, w), w).toBeCloseTo(at(spoken, w), 5);
    words.slice(1).forEach((w, i) => expect(w.start).toBeGreaterThanOrEqual(words[i].start));
  });
  it('starts every scene on its own first word, to the last one', () => {
    const script = Array.from({ length: 12 }, (_, i) => `Scene ${i} costs $${i + 1},500 and Bob-${i} agrees with everybody here.`).join(' ');
    const spoken = say(Array.from({ length: 12 }, (_, i) => `Scene ${i} costs ${i + 1} thousand five hundred dollars and Bob ${i} agrees with everybody here`).join(' '), 0.3);
    const beats = splitBeats(script), words = alignWords(script, spoken);
    const times = sceneTimes(directOffline(beats), words, spoken.at(-1)!.end);
    let n = 0;
    beats.forEach((b, i) => { if (i) expect(Math.abs(times[i].start - words[n].start)).toBeLessThan(0.15); expect(splitWords(b)[0]).toBe(words[n].text); n += splitWords(b).length; });
    const starts = spoken.filter((w) => w.text === 'Scene').map((w) => w.start);
    const mine = words.filter((w) => w.text === 'Scene').map((w) => w.start);
    expect(mine).toEqual(starts);
    expect(wordAt(words, spoken.at(-1)!.start + 0.01)).toBe(words.length - 1);
  });
  it('keeps every caption inside the safe area', () => {
    for (const measured of [100, 860, 1400, 4000]) expect((measured * captionSize(measured)) / 128).toBeLessThanOrEqual(860.001);
    expect(captionText('"Unbelievably!"')).not.toMatch(/"/);
  });
  it('tries the voice again, then another voice, then says so', async () => {
    const asked: unknown[] = [];
    const speech = (id: unknown) => ({ audio: Buffer.alloc(1), words: [], duration: 1, estimated: true, voice: id }) as any;
    const res = await synthesize('Hi there you.', 1, 'emma', async (_s, _r, id) => { asked.push(id); if (asked.length < 3) throw new Error('down'); return speech(id); });
    expect(asked).toEqual(['emma', 'emma', 'aria']);
    expect(res.voice).toBe('aria');
    await expect(synthesize('Hi there you.', 1, 'emma', async () => { throw new Error('down'); })).rejects.toThrow('down');
  });
});

describe('export helpers', () => {
  it('names every file differently', () => {
    const a = fileName('Part 3: Grandma Saw My Thoughts 😱', 1080, 'mp4', new Date(2026, 0, 2, 3, 4, 5));
    expect(a).toBe('blocktown-part-3-grandma-saw-my-thoughts-1080p-20260102-030405.mp4');
    expect(fileName('😱', 720, 'webm', new Date(2026, 0, 2, 3, 4, 6))).toMatch(/^blocktown-story-720p/);
  });
  it('estimates the time left without counting the time asleep', () => {
    const left = pace();
    let now = 1000, last: number | null = null;
    for (let f = 0; f <= 100; f++) last = left(f, 1000, (now += 100));
    expect(last).toBeCloseTo(90, 0);
    now += 600_000; // the phone was in a pocket for ten minutes
    for (let f = 101; f <= 160; f++) last = left(f, 1000, (now += 100));
    expect(last!).toBeLessThan(140);
  });
});

describe('memory of the browser', () => {
  const storage = (limit: number) => {
    const m = new Map<string, string>();
    return { map: m, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k), setItem: (k: string, v: string) => { if (v.length > limit) throw new DOMException('full', 'QuotaExceededError'); m.set(k, v); } };
  };
  it('brings a series back after a refresh', () => {
    vi.stubGlobal('localStorage', storage(1e6));
    const s = grow(grow(start(), one), two);
    saveSeries([s]);
    expect(loadSeries()).toEqual([s]);
    const d = { mode: 'next', idea: '', script: 'Hello there.', seriesId: 's1', part: 2, title: 'x' };
    saveDraft(d);
    expect(loadDraft()).toEqual(d);
  });
  it('gives up old pictures before it loses a story', () => {
    const s = grow(grow(start(), one), two);
    s.episodes.forEach((e) => { e.thumb = 'x'.repeat(8000); });
    const box = storage(JSON.stringify(s).length - 4000);
    vi.stubGlobal('localStorage', box);
    expect(saveSeries([s])).toBe(true);
    const back = loadSeries()[0];
    expect(back.episodes.map((e) => !!e.thumb)).toEqual([false, true]);
    expect(back.episodes.map((e) => e.script)).toEqual(s.episodes.map((e) => e.script));
    vi.stubGlobal('localStorage', storage(100));
    const told = vi.fn();
    onStorageTrouble(told);
    expect(saveSeries([s])).toBe(false);
    expect(told).toHaveBeenCalled();
  });
  it('is not upset by damaged or missing storage', () => {
    const box = storage(1e6);
    vi.stubGlobal('localStorage', box);
    box.map.set('blocktown-series', '{"broken');
    expect(loadSeries()).toEqual([]);
    expect(box.map.get('blocktown-series-damaged')).toBe('{"broken');
    box.map.set('blocktown-series', '[{"id":"a"},null]');
    expect(loadSeries()).toEqual([]);
    vi.stubGlobal('localStorage', undefined);
    expect(loadDraft()).toBeNull();
    expect(saveSeries([])).toBe(false);
  });
});
