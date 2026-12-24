import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { HttpsProxyAgent } from 'https-proxy-agent';
import type { Word } from '../shared/types';
import { estimateWords, splitWords } from '../shared/text';
import { alignWords } from '../shared/timeline';
import { CAST_VOICES, VOICES, isCastVoice, voiceOf, type VoiceId } from '../shared/voices';

const BYTES_PER_SECOND = 48_000 / 8; // the mp3 format below is constant 48 kbit/s

export interface Speech { audio: Buffer; words: Word[]; duration: number; estimated: boolean; /** The voice that was used. */ voice: VoiceId }

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Pulls word boundary events out of the metadata stream (times arrive in 100ns ticks). */
export function parseBoundaries(metadata: string): Word[] {
  const words: Word[] = [];
  let depth = 0, from = 0, inString = false, escaped = false;
  for (let i = 0; i < metadata.length; i++) {
    const ch = metadata[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') { if (!depth++) from = i; }
    else if (ch === '}' && !--depth) {
      try {
        for (const item of JSON.parse(metadata.slice(from, i + 1)).Metadata ?? []) {
          if (item.Type !== 'WordBoundary') continue;
          const start = item.Data.Offset / 1e7;
          // Edge sometimes reports a name as one event; captions need one word each.
          const parts = unxml(item.Data.text.Text).split(/\s+/).filter(Boolean);
          const perLetter = item.Data.Duration / 1e7 / parts.join('').length;
          let at = start;
          for (const text of parts) {
            const end = at + perLetter * text.length;
            words.push({ text, start: at, end });
            at = end;
          }
        }
      } catch { /* skip a damaged chunk */ }
    }
  }
  return words;
}

/** Edge drops punctuation from word events; take it back from the script. */
export function restorePunctuation(words: Word[], script: string): Word[] {
  let cursor = 0;
  const lower = script.toLowerCase();
  return words.map((w) => {
    const at = lower.indexOf(w.text.toLowerCase(), cursor);
    if (at < 0 || at - cursor > 60) return w;
    cursor = at + w.text.length;
    const tail = script.slice(cursor).match(/^[.,!?;:…"'”’)]+/)?.[0] ?? '';
    cursor += tail.length;
    return { ...w, text: w.text + tail };
  });
}

/** speed 1 is the voice's own pace, which matches the reference video. */
export function ratePercent(speed: number): string {
  const percent = Math.round((speed - 1) * 100);
  return `${percent >= 0 ? '+' : ''}${percent}%`;
}

async function synthesizeOnce(script: string, speed: number, id: unknown): Promise<Speech> {
  const voice = voiceOf(id);
  return { ...(await record(script, ratePercent(speed), voice.name, voice.pitch)), voice: voice.id };
}

async function record(script: string, rate: string, name: string, pitch: string): Promise<Omit<Speech, 'voice'>> {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const tts = new MsEdgeTTS({ ...(proxy ? { agent: new HttpsProxyAgent(proxy) } : {}), synthesisTimeoutMs: 20_000 });
  try {
    await tts.setMetadata(name, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const { audioStream, metadataStream } = tts.toStream(xml(script), { rate, pitch });
    const audio: Buffer[] = [];
    const meta: Buffer[] = [];
    metadataStream?.on('data', (d: Buffer) => meta.push(Buffer.from(d)));
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (d: Buffer) => audio.push(d));
      audioStream.on('end', () => resolve());
      audioStream.on('error', reject);
    });
    const mp3 = Buffer.concat(audio);
    if (!mp3.length) throw new Error('The voice service returned no audio.');
    const duration = mp3.length / BYTES_PER_SECOND;
    const words = restorePunctuation(parseBoundaries(Buffer.concat(meta).toString('utf8')), script);
    return words.length
      ? { audio: mp3, words, duration, estimated: false }
      : { audio: mp3, words: estimateWords(script, duration), duration, estimated: true };
  } finally {
    tts.close();
  }
}

/** Tries the chosen voice twice (the socket sometimes drops), then one of the others. */
export async function synthesize(script: string, speed: number, voice?: unknown, once: typeof synthesizeOnce = synthesizeOnce): Promise<Speech> {
  const wanted = voiceOf(voice).id;
  const other = VOICES.find((v) => v.id !== wanted)!.id;
  let failure: unknown;
  for (const id of [wanted, wanted, other, other]) {
    try {
      return await once(script, speed, id);
    } catch (e) {
      failure = e;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw failure;
}

/* ---------- dialogues: everybody has a voice of their own ---------- */

/** One mp3 frame of the format above: 24 ms in 144 bytes. */
const FRAME = 144, FRAME_SECONDS = 0.024;

/**
 * Takes out the long silences the voice leaves around sentences. Whole frames
 * go, so the sound stays intact, and every word moves by exactly what was cut.
 */
export function tighten(audio: Buffer, words: Word[], rest = 0.2, tail = rest): { audio: Buffer; words: Word[]; duration: number } {
  const frames = Math.floor(audio.length / FRAME), keep = new Array<boolean>(frames).fill(true);
  const cut = (from: number, to: number) => { for (let f = Math.ceil(from / FRAME_SECONDS); f < Math.floor(to / FRAME_SECONDS) && f < frames; f++) keep[f] = false; };
  // A frame leans on the ones just before it, so some silence stays in front of each word.
  const lead = 0.1;
  words.forEach((w, i) => { const next = words[i + 1]; if (next && next.start - w.end > rest + lead + 0.05) cut(w.end + rest, next.start - lead); });
  if (words[0]?.start > lead + 0.05) cut(0, words[0].start - lead);
  if (words.length) cut(words.at(-1)!.end + tail, frames * FRAME_SECONDS);
  const gone: number[] = [0];
  keep.forEach((k, f) => gone.push(gone[f] + (k ? 0 : 1)));
  const move = (t: number) => t - gone[Math.min(frames, Math.max(0, Math.floor(t / FRAME_SECONDS)))] * FRAME_SECONDS;
  const parts = keep.flatMap((k, f) => (k ? [audio.subarray(f * FRAME, (f + 1) * FRAME)] : []));
  return { audio: Buffer.concat(parts), words: words.map((w) => ({ ...w, start: move(w.start), end: Math.max(move(w.start) + 0.02, move(w.end)) })), duration: parts.length * FRAME_SECONDS };
}

/** Seconds of quiet after a line: a joke needs a moment, and we see the other one's face. */
const BEAT = 0.45;

export interface Spoken { text: string; /** An id from CAST_VOICES, or "narrator". */ voice: string }
type Recorder = (script: string, rate: string, name: string, pitch: string) => Promise<Omit<Speech, 'voice'>>;

/** Reads a dialogue: each line in the voice of its speaker, all lines in one recording. */
export async function speakLines(lines: Spoken[], speed: number, narrator?: unknown, once: Recorder = record): Promise<Speech & { missed: number }> {
  const teller = voiceOf(narrator);
  const parts = new Array<{ audio: Buffer; words: Word[]; duration: number; estimated: boolean }>(lines.length);
  let next = 0, missed = 0;
  const work = async () => {
    for (let i = next++; i < lines.length; i = next++) {
      const { text, voice } = lines[i], cast = isCastVoice(voice) ? CAST_VOICES[voice] : null;
      const own = cast ? { name: cast.name as string, pitch: cast.pitch as string, rate: ratePercent(speed * (1 + cast.rate / 100)) } : { name: teller.name as string, pitch: teller.pitch as string, rate: ratePercent(speed * 1.04) };
      const other = { ...own, name: own.name === VOICES[2].name ? VOICES[0].name : VOICES[2].name };
      let failure: unknown;
      for (const v of [own, own, other, other]) {
        try {
          const said = await once(text, v.rate, v.name, v.pitch);
          // Without word times nobody knows where the silence is.
          const cut = said.estimated ? said : tighten(said.audio, alignWords(text, said.words), 0.2, BEAT);
          parts[i] = { ...cut, estimated: said.estimated };
          if (v === other) missed++;
          break;
        } catch (e) {
          failure = e;
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      if (!parts[i]) throw failure;
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, lines.length) }, work));
  const words: Word[] = [];
  let at = 0;
  lines.forEach((l, i) => {
    const p = parts[i], own = p.words.length === splitWords(l.text).length ? p.words : estimateWords(l.text, p.duration);
    words.push(...own.map((w) => ({ ...w, start: w.start + at, end: w.end + at })));
    at += p.duration;
  });
  return { audio: Buffer.concat(parts.map((p) => p.audio)), words, duration: at, estimated: parts.some((p) => p.estimated), voice: teller.id, missed };
}
