import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { HttpsProxyAgent } from 'https-proxy-agent';
import type { Word } from '../shared/types';
import { estimateWords } from '../shared/text';
import { VOICES, voiceOf, type VoiceId } from '../shared/voices';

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
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const voice = voiceOf(id);
  const tts = new MsEdgeTTS({ ...(proxy ? { agent: new HttpsProxyAgent(proxy) } : {}), synthesisTimeoutMs: 20_000 });
  try {
    await tts.setMetadata(voice.name, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const { audioStream, metadataStream } = tts.toStream(xml(script), { rate: ratePercent(speed), pitch: voice.pitch });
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
      ? { audio: mp3, words, duration, estimated: false, voice: voice.id }
      : { audio: mp3, words: estimateWords(script, duration), duration, estimated: true, voice: voice.id };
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
