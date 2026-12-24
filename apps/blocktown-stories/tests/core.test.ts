import { afterEach, describe, expect, it, vi } from 'vitest';
import { directOffline, digitsFromWords } from '../shared/director';
import { EXAMPLE_SCRIPT } from '../shared/example';
import { normalizeShotList, repairJson } from '../shared/shotlist';
import { estimateWords, splitBeats, splitWords } from '../shared/text';
import { sceneTimes, wordAt } from '../shared/timeline';
import { ACTIONS, CAMERAS, LOCATIONS } from '../shared/types';
import { direct, MODELS, resetModels, writeScript } from '../server/groq';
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
    const words = parseBoundaries(chunk('Eli', 1_000_000) + chunk('lost', 5_000_000));
    expect(words[0]).toEqual({ text: 'Eli', start: 0.1, end: 0.30000000000000004 });
    expect(restorePunctuation(words, 'Eli, lost!').map((w) => w.text)).toEqual(['Eli,', 'lost!']);
    const pair = parseBoundaries(chunk('Willow Street', 0));
    expect(pair.map((w) => w.text)).toEqual(['Willow', 'Street']);
    expect(pair[1].start).toBeCloseTo(0.1, 5);
    expect([ratePercent(1), ratePercent(1.2), ratePercent(0.8)]).toEqual(['+8%', '+30%', '-14%']);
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
    const beats = ['In this town aura floats.', 'I walked to school.'];
    const shots = normalizeShotList({
      characters: [{ id: 'gran', name: 'Grandma' }, { id: 'hero', name: 'Eli', shirtColor: 'red', score: '1,500' }],
      scenes: [{ location: 'moon', actors: [{ id: 'Eli', action: 'fly', emotion: 'HAPPY', scoreDelta: '+500' }, { id: 'ghost' }], camera: 'Low Angle', prop: 'gun' }],
    }, beats);
    expect(shots.characters[0]).toMatchObject({ id: 'hero', shirtColor: '#1e6fe8', decal: 'star', hairStyle: 'spiky', score: 1500 });
    expect(shots.scenes.map((s) => s.text)).toEqual(beats);
    for (const scene of shots.scenes) {
      expect(LOCATIONS).toContain(scene.location);
      expect(CAMERAS).toContain(scene.camera);
      scene.actors.forEach((a) => expect(ACTIONS).toContain(a.action));
    }
    expect(shots.scenes[0]).toMatchObject({ camera: 'lowAngle', prop: 'none', actors: [{ id: 'hero', action: 'idle', emotion: 'happy', scoreDelta: 500 }] });
  });
  it('puts a spoken score change on the beat that says it', () => {
    const beats = ['He hands me a donut. Plus five thousand!', 'My aura jumps high.'];
    const shots = normalizeShotList({
      characters: [{ id: 'hero' }, { id: 'bob', score: 0 }],
      scenes: [{ actors: [{ id: 'bob' }] }, { actors: [{ id: 'hero', scoreDelta: 5000 }] }],
    }, beats);
    expect(shots.scenes.map((s) => s.actors.find((a) => a.id === 'hero')?.scoreDelta ?? 0)).toEqual([5000, 0]);
    expect(shots.characters[1].score).toBeGreaterThan(0);
    expect(splitBeats('The collector is known as Mr. Void, and he has a net.').join('|')).not.toContain('Mr.|');
  });
  it('changes scores only on real gains and losses', () => {
    expect(digitsFromWords('plus ten thousand, ninety nine thousand')).toBe('plus 10000, 99000');
    const shots = directOffline(['My name is Eli, and I have zero.', 'Even my grandma has ninety nine thousand.', 'Minus five thousand! Everyone laughed.', 'It went in! Plus ten thousand!']);
    expect(shots.scenes.map((s) => s.actors[0].scoreDelta)).toEqual([0, 0, -5000, 10000]);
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
    const res = await direct('In this town aura floats.');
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
    const res = await call('/api/script', { idea: 'aura' });
    expect(res.status).toBe(503);
    expect(res.body.error).toContain('GROQ_API_KEY');
  });
});
