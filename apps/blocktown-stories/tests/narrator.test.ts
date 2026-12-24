import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playFrom, isDialogue } from '../shared/play';
import { MAX_SCRIPT_WORDS, inPieces, plainScript, splitWords } from '../shared/text';
import { VOICES, standIn, voiceOf } from '../shared/voices';
import { badScript } from '../server/routes';
import { speakLines } from '../server/tts';

const words = (s: string) => splitWords(s).join(' ');
const story = Array.from({ length: 60 }, (_, i) => `On day ${i} my nose grew again, and nobody in the town knew what to say.`).join(' ');
const mp3 = Buffer.alloc(144 * 50);
const said = (text: string) => { const w = splitWords(text); return { audio: mp3, words: w.map((t, i) => ({ text: t, start: i * 0.05, end: i * 0.05 + 0.04 })), duration: 1.2, estimated: false }; };

describe('one narrator', () => {
  it('has a sample to listen to for every voice, and a stand-in that speaks the same language', () => {
    for (const v of VOICES) {
      expect(existsSync(`public/voices/${v.id}.mp3`) && statSync(`public/voices/${v.id}.mp3`).size, v.id).toBeGreaterThan(20_000);
      expect(standIn(v.id).lang).toBe(v.lang);
      expect(standIn(v.id).id).not.toBe(v.id);
    }
    expect(new Set(VOICES.map((v) => v.name)).size).toBe(VOICES.length);
  });

  it('reads everything in one voice, and starts over in another when that one stops answering', async () => {
    const lines = ['One is here.', 'Two is here.', 'Three is here.'].map((text) => ({ text, voice: 'narrator' })), used: string[] = [];
    const ok = await speakLines(lines, 1, 'asilia', async (t, _r, name) => { used.push(name); return said(t); });
    expect(new Set(used)).toEqual(new Set([voiceOf('asilia').name]));
    expect([ok.voice, ok.missed]).toEqual(['asilia', 0]);
    const by: Record<string, string> = {};
    const other = await speakLines(lines, 1, 'zuri', async (t, _r, name) => { if (name === voiceOf('zuri').name && t.startsWith('Two')) throw new Error('down'); by[t] = name; return said(t); });
    expect(other.voice).toBe('rafiki');
    expect(new Set(Object.values(by))).toEqual(new Set([voiceOf('rafiki').name]));
    expect(other.words.map((w) => w.text).join(' ')).toBe(lines.map((l) => l.text).join(' '));
  });

  it('loses no word of a long script', () => {
    expect(words(inPieces(story, 60).join(' '))).toBe(words(story));
    for (const p of inPieces(story, 60)) expect(splitWords(p).length).toBeLessThanOrEqual(60);
    const endless = 'word '.repeat(300).trim();
    expect(words(inPieces(endless, 60).join(' '))).toBe(endless);
    const talk = `Leo: ${story.slice(0, 900)}.\nMia: Stop it!\nLeo: Why?`;
    const play = playFrom(talk, []);
    expect(words(play.lines.map((l) => l.line).join(' '))).toBe(words(`${story.slice(0, 900)}. Stop it! Why?`));
    expect(play.lines.slice(0, -2).every((l) => l.speaker === 'Leo')).toBe(true);
  });

  it('takes the marks of a copied script off, not its words', () => {
    expect(plainScript('## Scene 1\n**Leo** ran home. 😱 [he waves]\nThen it *rained* (a lot).')).toBe('Scene 1\nLeo ran home.\nThen it *rained* (a lot).');
    expect(isDialogue('**Leo:** That is my bike!\n**Mia:** Prove it.')).toBe(true);
    expect(playFrom('**Leo:** That is my bike!\n**Mia:** Prove it.', []).lines.map((l) => [l.speaker, l.line])).toEqual([['Leo', 'That is my bike!'], ['Mia', 'Prove it.']]);
  });

  it('refuses a script that is too long instead of cutting it', () => {
    const w = (n: number) => 'word '.repeat(n);
    expect(badScript({ script: w(MAX_SCRIPT_WORDS) })).toBeNull();
    expect(badScript({ script: w(MAX_SCRIPT_WORDS + 1) })).toMatch(/too long/);
    expect(badScript({ lines: Array.from({ length: 160 }, () => ({ text: 'four words in here' })) })).toBeNull();
    expect(badScript({ lines: Array.from({ length: 161 }, () => ({ text: 'hi' })) })).toMatch(/too long/);
    expect(badScript({ lines: Array.from({ length: 100 }, () => ({ text: w(8) })) })).toMatch(/too long/);
    expect(badScript({ lines: [{ text: 'x'.repeat(500) }] })).toMatch(/Split it/);
  });
});
