import { creatureIn } from '../shared/creatures';
import { markX, planStory } from '../src/engine/blocking';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { directOffline, digitsFromWords } from '../shared/director';
import { EXAMPLE_SCRIPT } from '../shared/example';
import { normalizeShotList, repairJson } from '../shared/shotlist';
import { estimateDuration, estimateWords, splitBeats, splitWords } from '../shared/text';
import { sceneTimes, wordAt } from '../shared/timeline';
import { ACTIONS, EMOTIONS, LOCATIONS, SHOT_TYPES } from '../shared/types';
import { formatDelta, formatStat } from '../shared/stat';
import { direct, MODELS, resetModels, showsOverHeads, writeScript } from '../server/groq';
import { CITY_SHOTS, actionTime, checkCuts, editStory, type Cut } from '../src/engine/cinema';
import { parseBoundaries, ratePercent, restorePunctuation } from '../server/tts';
import { createApp } from '../server/app';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetModels();
});

const groqReply = (content: string, status = 200) =>
  new Response(JSON.stringify(status === 200 ? { choices: [{ message: { content } }] } : { error: {} }), { status });

describe('text and timing', () => {
  it('cuts a script into short beats without losing a word', () => {
    const beats = splitBeats(EXAMPLE_SCRIPT);
    expect(beats.join(' ')).toBe(splitWords(EXAMPLE_SCRIPT).join(' '));
    expect(Math.max(...beats.map((b) => splitWords(b).length))).toBeLessThanOrEqual(16);
  });
  it('estimates ordered word timings that fill the audio', () => {
    const words = estimateWords(EXAMPLE_SCRIPT, 50);
    expect(words).toHaveLength(splitWords(EXAMPLE_SCRIPT).length);
    words.slice(1).forEach((w, i) => expect(w.start).toBeGreaterThanOrEqual(words[i].end));
    expect(words.at(-1)!.end).toBeLessThanOrEqual(50.001);
  });
  it('starts each scene on its first word', () => {
    const beats = splitBeats(EXAMPLE_SCRIPT);
    const words = estimateWords(EXAMPLE_SCRIPT, 50);
    const times = sceneTimes(directOffline(beats), words, 50);
    let index = 0;
    times.forEach((time, i) => {
      if (i) expect(time.start).toBeCloseTo(words[index].start - 0.08, 5);
      index += splitWords(beats[i]).length;
    });
    expect(times.at(-1)!.end).toBeGreaterThan(50);
  });
  it('shows exactly one caption word at a time', () => {
    const words = [{ text: 'In', start: 0.1, end: 0.3 }, { text: 'this', start: 0.35, end: 0.6 }];
    expect([0, 0.2, 0.32, 0.4, 3].map((t) => wordAt(words, t))).toEqual([-1, 0, 0, 1, -1]);
  });
  it('reads Edge word events and puts punctuation back', () => {
    const chunk = (text: string, offset: number) => JSON.stringify({ Metadata: [{ Type: 'WordBoundary', Data: { Offset: offset, Duration: 2_000_000, text: { Text: text } } }] });
    const words = parseBoundaries(chunk('Kit', 1_000_000) + chunk('lost', 5_000_000));
    expect(words[0]).toEqual({ text: 'Kit', start: 0.1, end: 0.30000000000000004 });
    expect(restorePunctuation(words, 'Kit, lost!').map((w) => w.text)).toEqual(['Kit,', 'lost!']);
    const pair = parseBoundaries(chunk('Willow Street', 0));
    expect(pair.map((w) => w.text)).toEqual(['Willow', 'Street']);
    expect(pair[1].start).toBeCloseTo(0.1, 5);
    expect([ratePercent(1), ratePercent(1.2), ratePercent(0.8)]).toEqual(['+0%', '+20%', '-20%']);
  });
});

describe('director', () => {
  it('repairs the usual broken JSON', () => {
    expect(repairJson('```json\n{"a":[1,2,],}\n```')).toEqual({ a: [1, 2] });
    expect(repairJson('Sure! {"a":+500, "b":[{"c":"x"}{"c":"y"}]} hope that helps')).toEqual({ a: 500, b: [{ c: 'x' }, { c: 'y' }] });
    expect(repairJson('{"scenes":[{"text":"cut off')).toEqual({ scenes: [{ text: 'cut off' }] });
    expect(() => repairJson('no json here')).toThrow();
  });
  it('forces values into the schema and keeps the hero design', () => {
    const beats = ['Here you are paid to lie.', 'I said my shoes were gold and got ten dollars.'];
    const shots = normalizeShotList({
      characters: [{ id: 'bo', name: 'Bo' }, { id: 'hero', name: 'Kit', shirtColor: 'red', stat: { label: '', value: '1,500', icon: '$', color: 'green' } }],
      scenes: [{ location: 'moon', actors: [{ id: 'Kit', action: 'swim', emotion: 'HAPPY', statDelta: '+10' }, { id: 'ghost' }], camera: 'Low Angle', focusCharacter: 'nobody', duration: 99, transition: 'WHIP', prop: 'gun' }],
    }, beats);
    expect(shots.characters[0]).toMatchObject({ id: 'hero', shirtColor: '#1e6fe8', decal: 'star', hairStyle: 'spiky', stat: { value: 1500, icon: '$', color: '#12dc8c' } });
    expect(shots.characters[1].stat).toBeNull();
    expect(shots.scenes.map((s) => s.text)).toEqual(beats);
    for (const scene of shots.scenes) {
      expect(LOCATIONS).toContain(scene.location);
      expect(SHOT_TYPES).toContain(scene.shotType);
      scene.actors.forEach((a) => expect(ACTIONS).toContain(a.action));
    }
    expect(shots.scenes[0]).toMatchObject({ shotType: 'lowAngle', focusCharacter: 'hero', secondaryCharacter: null, duration: 2.8, transition: 'whip', prop: 'none', actors: [{ id: 'hero', action: 'idle', emotion: 'happy', statDelta: 10 }] });
  });
  it('puts nothing above heads unless the story counts something', () => {
    const beats = ['Everyone can hear my thoughts at school.', 'One day I thought about soup.'];
    const shots = normalizeShotList({
      characters: [{ id: 'hero', stat: { label: 'thoughts', value: 0 } }],
      scenes: [{ actors: [{ id: 'hero', statDelta: 1 }] }, { actors: [{ id: 'hero' }] }],
    }, beats);
    expect(shots.characters[0].stat).toBeNull();
    expect(shots.scenes[0].actors[0].statDelta).toBeNull();
    expect(directOffline(beats).characters.every((c) => c.stat === null)).toBe(true);
    expect(normalizeShotList({}, beats).characters.every((c) => c.stat === null)).toBe(true);
  });
  it('formats each kind of number', () => {
    const f = (label: string, icon: string, n: number) => formatStat({ label, icon }, n);
    expect([f('', '$', 1200), f('cm', '', 160), f('Level', '', 3), f('hearts', '❤️', 5), f('followers', '', 1200)])
      .toEqual(['$1,200', '160 cm', 'Level 3', '❤️ 5', '1,200 followers']);
    expect(formatDelta({ label: 'cm', icon: '' }, -4)).toBe('-4 cm');
  });
  it('puts a spoken change on the beat that says it', () => {
    const beats = ['I grew again. Plus five centimeters!', 'My hat flew off.'];
    const shots = normalizeShotList({
      characters: [{ id: 'hero', stat: { label: 'cm', value: 120 } }],
      scenes: [{ actors: [{ id: 'hero' }] }, { actors: [{ id: 'hero', statDelta: 5 }] }],
    }, beats);
    expect(shots.scenes.map((s) => s.actors[0].statDelta)).toEqual([5, null]);
    expect(splitBeats('I met Mr. Green, and he has a net.').join('|')).not.toContain('Mr.|');
  });
  it('takes the starting amount from the story and ignores changes nobody says', () => {
    const beats = ['I am one hundred twenty centimeters tall.', 'So I am very poor.', 'I ate a carrot and grew plus five centimeters.'];
    const shots = normalizeShotList({
      characters: [{ id: 'hero', stat: { label: 'cm', value: 0, icon: '📏', color: '#ff0000' } }],
      scenes: [{ actors: [{ id: 'hero', statDelta: 120 }] }, { actors: [{ id: 'hero' }] }, { actors: [{ id: 'hero', statDelta: 5 }] }],
    }, beats);
    expect(shots.characters[0].stat).toMatchObject({ value: 120, color: '#12dc8c' });
    expect(formatStat(shots.characters[0].stat!, 120)).toBe('120 cm');
    expect(shots.scenes.map((s) => s.actors[0].statDelta)).toEqual([null, null, 5]);
  });
  it('counts only what the narration counts', () => {
    expect(digitsFromWords('plus ten thousand, ninety nine thousand')).toBe('plus 10000, 99000');
    const shots = directOffline(['My bank has ninety dollars.', 'Minus five dollars!', 'Then plus ten dollars.']);
    expect(shots.characters[0].stat).toMatchObject({ icon: '$', value: 0 });
    expect(shots.scenes.map((s) => s.actors[0].statDelta)).toEqual([null, -5, 10]);
  });
  it('asks for numbers only when an idea puts something over heads', () => {
    expect(['your height floats above your head', 'a heart hangs over their heads'].map(showsOverHeads)).toEqual([true, true]);
    expect(['you get money every time you lie', 'everyone can hear your thoughts at school'].map(showsOverHeads)).toEqual([false, false]);
  });
  it('asks the writer to follow the idea only', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    let prompt = '';
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      prompt = JSON.parse(String(init.body)).messages[0].content;
      return groqReply('word '.repeat(150));
    }));
    await writeScript('idea');
    expect(prompt).not.toMatch(/aura|grandma|\bEli\b/i);
    expect(prompt).toContain('Follow that idea and nothing else');
  });
});

describe('creatures', () => {
  it('knows a creature from a person', () => {
    expect(['Monster', 'a big dragon', 'ghosts', 'Robot', 'puppy', 'spider', 'slime', 'cat'].map(creatureIn)).toEqual(['monster', 'dragon', 'ghost', 'robot', 'dog', 'spider', 'slime', 'cat']);
    expect(['Catherine', 'Mr. Wolf', 'Grandma', 'Bob'].map(creatureIn)).toEqual([null, null, null, null]);
  });
  it('never leaves a monster as a person', () => {
    const beats = ['I saw a monster.', 'The monster roared.', 'I ran.'];
    const named = normalizeShotList({ characters: [{ id: 'hero' }, { id: 'm1', name: 'Monster', shirtColor: '#00ff00' }], scenes: beats.map(() => ({ actors: [{ id: 'hero' }, { id: 'm1' }] })) }, beats);
    expect(named.characters[1].creatureType).toBe('monster');
    const forgotten = normalizeShotList({ characters: [{ id: 'hero' }], scenes: beats.map(() => ({ actors: [{ id: 'hero' }] })) }, beats);
    expect(forgotten.characters.map((c) => c.creatureType)).toEqual(['human', 'monster']);
    expect(forgotten.scenes[0].actors[1]).toMatchObject({ id: 'monster', action: 'roar' });
    expect(directOffline(beats).characters.map((c) => c.creatureType)).toEqual(['human', 'monster']);
  });
  it('does not cast a passing comparison', () => {
    const beats = ['His hat looked like a sleeping cat.', 'I laughed.'];
    expect(normalizeShotList({ characters: [{ id: 'hero' }], scenes: [{}, {}] }, beats).characters).toHaveLength(1);
  });
});

describe('blocking', () => {
  const scene = (action: string, more: object[] = [], camera = 'tracking') => ({ location: 'town', camera, prop: 'none', actors: [{ id: 'hero', action, emotion: 'happy' }, ...more] });
  const gran = (action = 'idle') => ({ id: 'gran', action, emotion: 'happy' });
  const beast = (action: string) => ({ id: 'beast', action, emotion: 'angry' });
  const raw = {
    characters: [{ id: 'hero' }, { id: 'gran', name: 'Gran' }, { id: 'beast', name: 'Monster', creatureType: 'monster' }],
    scenes: [scene('walk'), scene('walk', [gran()]), scene('laugh', [gran('point')]), scene('idle', [beast('roar')], 'reveal'), scene('run', [beast('chase')])],
  };
  const beats = raw.scenes.map((_, i) => `Beat number ${i} is here.`);
  const plans = planStory(normalizeShotList(raw, beats), beats.map((_, i) => ({ start: i * 3, end: i * 3 + 3 })));

  it('walks along the street, not at the camera', () => {
    expect(plans[0]).toMatchObject({ gait: 'walk', dir: 1, hero: { facing: 1 } });
    expect(plans[0].heroTo - plans[0].heroFrom).toBeGreaterThan(5);
  });
  it('keeps everyone where they were when the scene changes', () => {
    plans.slice(1).forEach((p, i) => expect(p.heroFrom).toBe(plans[i].heroTo));
  });
  it('makes people who talk face each other', () => {
    for (const p of [plans[1], plans[2]]) {
      expect(p.others[0].facing).toBe(-1);
      expect(markX(p, p.others[0], p.end)).toBeGreaterThan(p.heroTo);
    }
    expect(plans[2].hero.facing).toBe(1);
  });
  it('reveals a monster, then flees the other way with it behind', () => {
    expect(plans[3]).toMatchObject({ reveal: true, beast: 'beast', gait: 'stand' });
    expect(plans[4]).toMatchObject({ reveal: false, gait: 'run', dir: -1, hero: { facing: -1 } });
    expect(plans[4].others[0].facing).toBe(-1);
    expect(markX(plans[4], plans[4].others[0], plans[4].end)).toBeGreaterThan(plans[4].heroTo);
  });
});

describe('editing', () => {
  const film = (raw: { characters?: object[]; scenes: object[] }, beats: string[]) => {
    const shots = normalizeShotList(raw, beats);
    const script = beats.join(' ');
    const seconds = estimateDuration(script);
    const words = estimateWords(script, seconds);
    const times = sceneTimes(shots, words, seconds);
    return { shots, words, times, cuts: editStory(shots, times, planStory(shots, times), words) };
  };
  /** Every rule from the brief, on one film. */
  const obeys = (cuts: Cut[], total: number) => {
    expect(cuts[0].start).toBe(0);
    expect(cuts.at(-1)!.end).toBeCloseTo(total, 5);
    cuts.forEach((c, i) => {
      expect(c.end - c.start).toBeLessThanOrEqual(3);
      expect(c.end - c.start).toBeGreaterThan(0.45);
      if (i) {
        expect(c.start).toBeCloseTo(cuts[i - 1].end, 5);
        expect(c.type).not.toBe(cuts[i - 1].type);
      }
    });
    const report = checkCuts(cuts, cuts.map((c) => CITY_SHOTS.has(c.type)));
    expect(report.rules.filter((r) => !r.ok)).toEqual([]);
  };
  const lines = ['In this town everybody can see your money.', 'I walked past the bakery.', '"Is that all you have?" Grandma asked me.', 'I lost it. Minus ten dollars!', 'Everyone laughed at me in the street for a very long time.', 'Then I found a coin. Plus fifty dollars!', 'A monster roared behind me.', 'So I ran.', 'The monster was right behind me and it was so hungry.', 'Then it whispered my name.'];

  it('keeps the rules whatever the director sends', () => {
    let seed = 7;
    const any = <T,>(list: readonly T[]) => list[(seed = (seed * 1103515245 + 12345) % 2147483648) % list.length];
    for (let story = 0; story < 60; story++) {
      const beats = Array.from({ length: 6 + (story % 9) }, () => any(lines));
      const same = any(SHOT_TYPES);
      const { cuts, times } = film({
        characters: [{ id: 'hero', stat: { value: 20, icon: '$' } }, { id: 'gran', name: 'Grandma' }, { id: 'm', name: 'Monster', creatureType: 'monster' }],
        // Half of the films get the same shot for every scene, which must be fixed.
        scenes: beats.map(() => ({ location: any(LOCATIONS), shotType: story % 2 ? same : any(SHOT_TYPES), duration: any([0.2, 1.5, 9]), transition: any(['cut', 'whip']), actors: [{ id: 'hero', action: any(ACTIONS), emotion: any(EMOTIONS) }, ...any([[], [{ id: 'gran', action: 'idle' }], [{ id: 'm', action: 'roar' }]])] })),
      }, beats);
      obeys(cuts, times.at(-1)!.end);
    }
  });
  it('opens on the town, its people, then the hero', () => {
    const { cuts } = film({ scenes: [] }, lines);
    expect(cuts.slice(0, 3).map((c) => c.type)).toEqual(['aerial', 'crowdPan', expect.stringMatching(/Tracking|twoShot|closeup/)]);
    obeys(cuts, cuts.at(-1)!.end);
  });
  it('shows a number changing, then somebody reacting', () => {
    const { cuts, words } = film({ characters: [{ id: 'hero', stat: { value: 20, icon: '$' } }], scenes: lines.map(() => ({ actors: [{ id: 'hero' }] })) }, lines);
    const inserts = cuts.flatMap((c, i) => (c.type === 'statInsert' ? [i] : []));
    expect(inserts).toHaveLength(2);
    for (const i of inserts) {
      expect(words.some((w) => /^(plus|minus)/i.test(w.text) && w.start >= cuts[i].start && w.start < cuts[i].end)).toBe(true);
    }
    expect(cuts[inserts[0] + 1].type).toBe('reaction');
  });
  it('introduces every new place', () => {
    const beats = lines.slice(0, 6);
    const { cuts } = film({ scenes: beats.map((_, i) => ({ location: i < 3 ? 'town' : 'park', actors: [{ id: 'hero' }] })) }, beats);
    expect(['aerial', 'cityWide']).toContain(cuts.find((c) => c.place === 'park')!.type);
  });
  it('slows the action for half a second, never the clock', () => {
    const cut = { start: 1, end: 3, slow: 1.5 } as Cut;
    expect([1.4, 1.5, 2, 3].map((t) => Number(actionTime(cut, t).toFixed(2)))).toEqual([1.4, 1.5, 1.85, 2.85]);
  });
});

describe('Groq', () => {
  it('falls back to the smaller model', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    const models: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      const { model } = JSON.parse(String(init.body));
      models.push(model);
      return model === MODELS[0] ? groqReply('', 429) : groqReply('In this town ' + 'word '.repeat(147));
    }));
    await expect(writeScript('idea')).resolves.toMatchObject({ model: MODELS[1], words: 150 });
    expect(models).toEqual(MODELS.slice(0, 2));
  });
  it('skips retired models and stops asking for them', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    const models: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      const { model } = JSON.parse(String(init.body));
      models.push(model);
      return model.startsWith('llama') ? groqReply('', 404) : groqReply('In this town ' + 'word '.repeat(147));
    }));
    await writeScript('idea');
    await writeScript('idea');
    expect(models).toEqual([...MODELS.slice(0, 3), MODELS[2]]);
  });
  it('retries the director once, then succeeds', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    const good = JSON.stringify({ title: 'Ok', characters: [{ id: 'hero' }], scenes: [{ actors: [{ id: 'hero', action: 'mew' }] }] });
    const fetch = vi.fn().mockResolvedValueOnce(groqReply('not json')).mockResolvedValueOnce(groqReply(good));
    vi.stubGlobal('fetch', fetch);
    const res = await direct('Here everyone can fly.');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(res.shots.scenes[0].actors[0].action).toBe('mew');
    expect(res.warning).toBeUndefined();
  });
  it('uses the built-in director when both replies are unusable', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    vi.stubGlobal('fetch', vi.fn(async () => groqReply('nope')));
    const res = await direct(EXAMPLE_SCRIPT);
    expect(res.model).toBe('offline');
    expect(res.warning).toBeTruthy();
  });
});

describe('API', () => {
  async function call(path: string, body: unknown) {
    const server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const real = globalThis.fetch;
    try {
      const res = await real(`http://127.0.0.1:${(server.address() as { port: number }).port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    } finally {
      server.close();
    }
  }
  it('rejects bad input and explains a missing key', async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    expect((await call('/api/script', {})).status).toBe(400);
    expect((await call('/api/tts', { script: 'word '.repeat(500) })).status).toBe(400);
    const res = await call('/api/script', { idea: 'flying' });
    expect(res.status).toBe(503);
    expect(res.body.error).toContain('GROQ_API_KEY');
  });
});
