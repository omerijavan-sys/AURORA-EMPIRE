/** Edits to the project used by the panels and the keyboard shortcuts (each is one undo step). */
import type { Store } from "./store";
import { mapClip } from "./store";
import { emptySteps, newTrack, TRACK_COLORS, uid, type Clip, type Doc, type MarkerLabel, type TrackType } from "./types";
import { beatsPerBar, clipEnd, secToBeats, snap, splitClip } from "./theory";

export function addTrack(store: Store, type: TrackType): string {
  const n = store.state.doc.tracks.filter((t) => t.type === type).length + 1;
  const t = newTrack(type, n);
  if (n > 1) t.color = TRACK_COLORS[(store.state.doc.tracks.length) % TRACK_COLORS.length];
  t.arm = false;
  store.doc((d) => ({ ...d, tracks: [...d.tracks, t] }));
  return t.id;
}
export function deleteTrack(store: Store, id: string) {
  store.doc((d) => ({ ...d, tracks: d.tracks.filter((t) => t.id !== id), clips: d.clips.filter((c) => c.track !== id) }));
}
export function moveTrack(store: Store, id: string, dir: -1 | 1) {
  store.doc((d) => {
    const i = d.tracks.findIndex((t) => t.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= d.tracks.length) return d;
    const tracks = [...d.tracks]; [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
    return { ...d, tracks };
  });
}

/** An empty piano-roll clip (one bar, looping) on a track at a beat. */
export function addNotesClip(store: Store, trackId: string, at: number): string {
  const bar = beatsPerBar(store.state.time_sig);
  const c: Clip = { id: uid(), track: trackId, kind: "notes", name: "Pattern", start: at, length: bar * 2, offset: 0, loop: true, fadeIn: 0, fadeOut: 0, gain: 1, notes: [], contentLength: bar };
  store.doc((d) => ({ ...d, clips: [...d.clips, c] }));
  return c.id;
}
/** The drum pads' pattern as a clip on a track (one bar, repeating over two bars). */
export function addDrumClip(store: Store, trackId: string, at: number, steps: number[][]): string {
  const c: Clip = { id: uid(), track: trackId, kind: "drums", name: "Drums", start: at, length: (steps[0].length / 4) * 2, offset: 0, loop: true,
    fadeIn: 0, fadeOut: 0, gain: 1, steps: steps.map((r) => [...r]), stepsPerBeat: 4 };
  store.doc((d) => ({ ...d, clips: [...d.clips, c] }));
  return c.id;
}
/** A recording or generated song as a clip. */
export function addAudioClip(store: Store, trackId: string, at: number, src: "rec" | "gen", ref: string, seconds: number, name: string): string {
  const c: Clip = { id: uid(), track: trackId, kind: "audio", name, start: at, length: Math.max(0.25, secToBeats(seconds, store.state.bpm)), offset: 0,
    loop: false, fadeIn: 0, fadeOut: 0, gain: 1, audio: { src, ref, duration: seconds, offset: 0 } };
  store.doc((d) => ({ ...d, clips: [...d.clips, c] }));
  return c.id;
}

export function deleteClip(store: Store, id: string) { store.doc((d) => ({ ...d, clips: d.clips.filter((c) => c.id !== id) })); }
export function splitAt(store: Store, id: string, beat: number): string | null {
  const c = store.state.doc.clips.find((x) => x.id === id);
  if (!c) return null;
  const parts = splitClip(c, beat, store.state.bpm, uid());
  if (!parts) return null;
  store.doc((d) => ({ ...d, clips: d.clips.flatMap((x) => x.id === id ? parts : [x]) }));
  return parts[1].id;
}
/** A copy placed right after the clip. */
export function duplicateClip(store: Store, id: string): string | null {
  const c = store.state.doc.clips.find((x) => x.id === id);
  if (!c) return null;
  const copy = cloneClip(c, clipEnd(c), c.track);
  store.doc((d) => ({ ...d, clips: [...d.clips, copy] }));
  return copy.id;
}
export function cloneClip(c: Clip, start: number, track: string): Clip {
  return { ...c, id: uid(), start, track, notes: c.notes?.map((n) => ({ ...n })), steps: c.steps?.map((r) => [...r]), audio: c.audio ? { ...c.audio } : undefined };
}
export function pasteClip(store: Store, c: Clip, at: number, track: string): string {
  const copy = cloneClip(c, at, track);
  store.doc((d) => ({ ...d, clips: [...d.clips, copy] }));
  return copy.id;
}
export function setClip(store: Store, id: string, patch: Partial<Clip>, merge?: string) { store.doc((d) => mapClip(d, id, (c) => ({ ...c, ...patch })), merge); }

export function addMarker(store: Store, at: number, label: MarkerLabel) {
  store.doc((d) => ({ ...d, markers: [...d.markers.filter((m) => Math.abs(m.beat - at) > 1e-6), { id: uid(), beat: at, label }].sort((a, b) => a.beat - b.beat) }));
}
export function deleteMarker(store: Store, id: string) { store.doc((d) => ({ ...d, markers: d.markers.filter((m) => m.id !== id) })); }

/** The first track of a type, made when there is none. */
export function trackOfType(store: Store, type: TrackType): string {
  return store.state.doc.tracks.find((t) => t.type === type)?.id ?? addTrack(store, type);
}

/** Where a new clip goes: the playhead, on the grid. */
export const placeAt = (d: Doc, beat: number) => snap(beat, d.snap || 0.25);
export { emptySteps };
