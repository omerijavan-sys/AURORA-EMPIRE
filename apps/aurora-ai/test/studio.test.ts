// Astria Studio: timing math, piano-roll and drum scheduling, clip editing, WAV export, undo, and the server's input checks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { beatsPerBar, barBeat, clickStep, contentLength, fadeAt, hitEvents, inScale, noteEvents, quantize, snap, songEnd, splitClip, syllables } from "../src/studio/theory";
import { encodeWav, fileName } from "../src/studio/engine/wav";
import { keepUnderFullScale } from "../src/studio/engine/render";
import { Store } from "../src/studio/store";
import { emptySteps, newDoc, type Clip } from "../src/studio/types";
import { buildPrompt, cleanDoc, cleanGen, cleanMeta, Invalid, recType } from "../../../backend/functions/_shared/astria-studio";

const UID = "11111111-2222-4333-8444-555555555555";
const PID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const notesClip = (over: Partial<Clip> = {}): Clip => ({ id: "c1", track: "t1", kind: "notes", name: "P", start: 4, length: 8, offset: 0, loop: true,
  fadeIn: 0, fadeOut: 0, gain: 1, notes: [{ p: 60, s: 0, l: 1, v: 1 }, { p: 64, s: 2, l: 1, v: 0.5 }], contentLength: 4, ...over });

test("bars and clicks follow the time signature", () => {
  assert.equal(beatsPerBar("4/4"), 4); assert.equal(beatsPerBar("3/4"), 3); assert.equal(beatsPerBar("6/8"), 3); assert.equal(beatsPerBar("7/8"), 3.5);
  assert.equal(clickStep("6/8"), 0.5); assert.equal(clickStep("4/4"), 1);
  assert.equal(barBeat(0, "4/4"), "1.1"); assert.equal(barBeat(5, "4/4"), "2.2"); assert.equal(barBeat(3.5, "6/8"), "2.2");
});

test("snap and quantize", () => {
  assert.equal(snap(1.13, 0.25), 1.25); assert.equal(snap(-2, 1), 0); assert.equal(snap(1.13, 0), 1.13);
  assert.deepEqual(quantize([{ p: 60, s: 0.12, l: 0.3, v: 1 }], 0.25), [{ p: 60, s: 0, l: 0.25, v: 1 }]);
});

test("scale highlighting", () => {
  assert.equal(inScale(60, "C", "major"), true); assert.equal(inScale(61, "C", "major"), false);
  assert.equal(inScale(63, "C", "minor"), true); assert.equal(inScale(62, "D", "pentatonic_minor"), true); assert.equal(inScale(63, "D", "pentatonic_minor"), false);
});

test("a looping notes clip repeats its pattern on the timeline", () => {
  const ev = noteEvents(notesClip(), 0, 20);
  assert.deepEqual(ev.map((e) => [e.beat, e.pitch]), [[4, 60], [6, 64], [8, 60], [10, 64]]);
  assert.equal(ev[1].velocity, 0.5);
  // only what starts in the window
  assert.deepEqual(noteEvents(notesClip(), 5, 8.5).map((e) => e.beat), [6, 8]);
});

test("a notes clip that doesn't loop plays once, and offset shifts it", () => {
  assert.deepEqual(noteEvents(notesClip({ loop: false }), 0, 20).map((e) => e.beat), [4, 6]);
  assert.deepEqual(noteEvents(notesClip({ offset: 2, length: 4 }), 0, 20).map((e) => [e.beat, e.pitch]), [[4, 64], [6, 60]]);
});

test("notes are cut at the clip's end", () => {
  const ev = noteEvents(notesClip({ length: 2.5, notes: [{ p: 60, s: 2, l: 2, v: 1 }] }), 0, 20);
  assert.equal(ev.length, 1); assert.equal(ev[0].length, 0.5);
});

test("drum steps become hits at sixteenth notes", () => {
  const steps = emptySteps(); steps[0][0] = 1; steps[1][4] = 0.8; steps[3][2] = 0.5;
  const c: Clip = { id: "d", track: "t", kind: "drums", name: "D", start: 8, length: 8, offset: 0, loop: true, fadeIn: 0, fadeOut: 0, gain: 1, steps, stepsPerBeat: 4 };
  assert.equal(contentLength(c), 4);
  const ev = hitEvents(c, 0, 100);
  assert.deepEqual(ev.map((e) => [e.beat, e.pad]), [[8, 0], [8.5, 3], [9, 1], [12, 0], [12.5, 3], [13, 1]]);
  assert.deepEqual(hitEvents(c, 8.4, 9.1).map((e) => e.pad), [3, 1]);
});

test("fades scale the level", () => {
  const c = notesClip({ fadeIn: 2, fadeOut: 2 });
  assert.equal(fadeAt(c, 4), 0); assert.equal(fadeAt(c, 5), 0.5); assert.equal(fadeAt(c, 8), 1); assert.equal(fadeAt(c, 11), 0.5);
});

test("splitting keeps both halves in place", () => {
  const [l, r] = splitClip(notesClip(), 7, 120, "c2")!;
  assert.equal(l.length, 3); assert.equal(r.start, 7); assert.equal(r.length, 5); assert.equal(r.offset, 3);
  assert.deepEqual([...noteEvents(l, 0, 20), ...noteEvents(r, 0, 20)].map((e) => e.beat), noteEvents(notesClip(), 0, 20).map((e) => e.beat));
  assert.equal(splitClip(notesClip(), 4, 120, "x"), null);
  const audio: Clip = { ...notesClip(), kind: "audio", notes: undefined, audio: { src: "rec", ref: "x", duration: 10, offset: 0.5 } };
  const [, ra] = splitClip(audio, 6, 120, "a2")!;
  assert.equal(ra.audio!.offset, 1.5);   // 2 beats at 120 BPM = 1 second
  assert.equal(songEnd([l, r], 4), 12);
});

test("syllables", () => {
  assert.equal(syllables("Hello world"), 3);
  assert.equal(syllables("Nakupenda sana"), 6);
  assert.equal(syllables("I love the time"), 4);
  assert.equal(syllables(""), 0);
});

test("WAV export writes a valid 16-bit stereo file", () => {
  const n = 4;
  const ch = [new Float32Array([0, 1, -1, 0.5]), new Float32Array([0, -0.5, 2, -2])];
  const buf = encodeWav({ numberOfChannels: 2, sampleRate: 44100, length: n, getChannelData: (i) => ch[i] });
  const v = new DataView(buf);
  const s = (o: number) => String.fromCharCode(...new Uint8Array(buf, o, 4));
  assert.equal(s(0), "RIFF"); assert.equal(s(8), "WAVE"); assert.equal(s(36), "data");
  assert.equal(v.getUint16(22, true), 2); assert.equal(v.getUint32(24, true), 44100); assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), n * 2 * 2); assert.equal(buf.byteLength, 44 + 16);
  assert.equal(v.getInt16(44 + 4, true), 32767); assert.equal(v.getInt16(44 + 6, true), -16384); assert.equal(v.getInt16(44 + 10, true), 32767);  // clipped
  assert.equal(fileName("My Song: Remix!", "wav"), "My Song Remix.wav"); assert.equal(fileName("///", "wav"), "Astria Studio.wav");
});

test("an export that would clip is turned down just enough", () => {
  const ch = [new Float32Array([0.5, -1.6, 0.2]), new Float32Array([0.1, 0.8, -0.4])];
  const g = keepUnderFullScale({ numberOfChannels: 2, getChannelData: (i) => ch[i] });
  assert.ok(Math.abs(Math.abs(ch[0][1]) - 0.977) < 1e-6); assert.ok(Math.abs(g - 0.977 / 1.6) < 1e-6);
  const quiet = [new Float32Array([0.3])];
  assert.equal(keepUnderFullScale({ numberOfChannels: 1, getChannelData: () => quiet[0] }), 1); assert.ok(Math.abs(quiet[0][0] - 0.3) < 1e-6);
});

test("undo and redo, and a drag is one step", () => {
  const st = new Store({ name: "x", bpm: 120, key_root: "C", scale: "major", time_sig: "4/4", doc: newDoc(), lyrics: "" });
  st.update((s) => ({ ...s, bpm: 100 }));
  for (let i = 0; i < 5; i++) st.update((s) => ({ ...s, bpm: s.bpm + 1 }), "drag");
  assert.equal(st.state.bpm, 105);
  st.undo(); assert.equal(st.state.bpm, 100);
  st.undo(); assert.equal(st.state.bpm, 120); assert.equal(st.canUndo, false);
  st.redo(); st.redo(); assert.equal(st.state.bpm, 105);
  st.update((s) => ({ ...s, bpm: 90 })); assert.equal(st.canRedo, false);
});

// ---------------------------------------------------------------- the server's checks (backend/functions/_shared/astria-studio.ts)
test("a new project's document passes the server's checks unchanged", () => {
  const d = newDoc();
  const c = cleanDoc(JSON.parse(JSON.stringify(d)), UID, PID);
  assert.equal(c.tracks.length, 6); assert.deepEqual(c.tracks.map((t) => t.type), ["vocal", "drums", "bass", "melody", "chords", "fx"]);
  assert.equal(c.pattern!.steps.length, 16);
});

test("the server keeps clips of every kind and drops unknown fields", () => {
  const d = newDoc();
  const t = d.tracks[0].id;
  const doc = { ...d, extra: "x", clips: [
    { ...notesClip({ track: t }), evil: "<script>" },
    { id: "a1", track: t, kind: "audio", name: "Take", start: 0, length: 4, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1, audio: { src: "rec", ref: `${UID}/${PID}/abc.webm`, duration: 2, offset: 0 } },
    { id: "g1", track: t, kind: "audio", name: "AI", start: 0, length: 4, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1, audio: { src: "gen", ref: PID.toUpperCase(), duration: 30, offset: 0 } },
    { id: "d1", track: t, kind: "drums", name: "D", start: 0, length: 4, offset: 0, loop: true, fadeIn: 0, fadeOut: 0, gain: 1, steps: emptySteps(), stepsPerBeat: 4 },
  ] };
  const c = cleanDoc(doc, UID, PID);
  assert.equal(c.clips.length, 4);
  assert.equal((c as Record<string, unknown>).extra, undefined); assert.equal((c.clips[0] as Record<string, unknown>).evil, undefined);
  assert.equal(c.clips[2].audio.ref, PID);
});

test("the server refuses recordings from someone else or another project, and bad values", () => {
  const d = newDoc(); const t = d.tracks[0].id;
  const audio = (ref: string) => ({ ...d, clips: [{ id: "a", track: t, kind: "audio", name: "x", start: 0, length: 1, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1, audio: { src: "rec", ref, duration: 1, offset: 0 } }] });
  assert.throws(() => cleanDoc(audio(`99999999-2222-4333-8444-555555555555/${PID}/a.webm`), UID, PID), Invalid);
  assert.throws(() => cleanDoc(audio(`${UID}/99999999-bbbb-4ccc-8ddd-eeeeeeeeeeee/a.webm`), UID, PID), Invalid);
  assert.throws(() => cleanDoc(audio(`${UID}/${PID}/../x.webm`), UID, PID), Invalid);
  assert.throws(() => cleanDoc({ ...d, clips: [{ ...notesClip(), track: "nope" }] }, UID, PID), Invalid);
  assert.throws(() => cleanDoc({ ...d, tracks: [{ ...d.tracks[0], volume: 9 }] }, UID, PID), Invalid);
  assert.throws(() => cleanDoc({ ...d, tracks: [d.tracks[0], d.tracks[0]] }, UID, PID), Invalid);
  assert.throws(() => cleanDoc({ ...d, loop: { on: true, start: 8, end: 4 } }, UID, PID), Invalid);
  assert.throws(() => cleanDoc({ ...d, clips: Array.from({ length: 700 }, (_, i) => ({ ...notesClip({ track: t }), id: `c${i}` })) }, UID, PID), Invalid);
  assert.throws(() => cleanMeta({ name: "", bpm: 120, key_root: "C", scale: "major", time_sig: "4/4" }), Invalid);
  assert.throws(() => cleanMeta({ name: "x", bpm: 500, key_root: "C", scale: "major", time_sig: "4/4" }), Invalid);
  assert.throws(() => cleanMeta({ name: "x", bpm: 120, key_root: "H", scale: "major", time_sig: "4/4" }), Invalid);
  assert.deepEqual(recType("audio/webm;codecs=opus"), { mime: "audio/webm", ext: "webm" });
  assert.throws(() => recType("text/html"), Invalid);
});

test("the prompt carries tempo, key, part and lyrics, and stays under 2,000 characters", () => {
  const p = { bpm: 98, key_root: "A", scale: "minor", time_sig: "4/4", lyrics: "[Chorus]\nNakupenda sana" };
  const song = cleanGen({ project_id: PID, model: "lyria-4", prompt: "  love song ", style: "Afrobeats", mood: "Romantic", seconds: 150, target: "song", use_lyrics: true });
  const a = buildPrompt(song, p, null);
  assert.match(a, /^love song Genre: Afrobeats\. Mood: Romantic\. Tempo: 98 BPM, 4\/4 time, key of A minor\. Length: about 2 minutes 30 seconds\.\nLyrics:\n\[Chorus\]/);
  const drums = cleanGen({ project_id: PID, model: "lyria-clip", prompt: "", style: "Amapiano", target: "track", track_id: "abc", track_type: "drums", use_lyrics: true });
  const b = buildPrompt(drums, p, 30);
  assert.match(b, /drums and percussion only/); assert.match(b, /Instrumental only/); assert.doesNotMatch(b, /Lyrics|Length/);
  const long = buildPrompt(song, { ...p, lyrics: "la la la\n".repeat(400) }, null);
  assert.ok(long.length <= 2000);
  assert.throws(() => cleanGen({ project_id: PID, model: "lyria-4", prompt: "", target: "song" }), Invalid);
  assert.throws(() => cleanGen({ project_id: "x", model: "lyria-4", prompt: "a" }), Invalid);
  assert.throws(() => cleanGen({ project_id: PID, model: "lyria-4", prompt: "a", target: "track", track_type: "drums" }), Invalid);
});
