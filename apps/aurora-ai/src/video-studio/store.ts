/**
 * The editor's state: the project, what is selected, the playhead, and undo/redo (whole-project snapshots, up to 100).
 * Edits go through `edit` (one undo step) or `live` + `commit` (a drag: many updates, one undo step).
 */
import { useSyncExternalStore } from "react";
import { srcSpan } from "./anim";
import type { ClipItem, Item, KeyProp, MediaInfo, Project, TextItem, Track, TrackKind, Word } from "./types";
import { clamp, end, fits, newClip, newText, projectDuration, uid } from "./types";

export interface State { project: Project; selected: string[]; playhead: number; playing: boolean; zoom: number; snap: boolean; dirty: number }
type Listener = () => void;

export class Editor {
  s: State;
  private undoStack: string[] = []; private redoStack: string[] = [];
  private subs = new Set<Listener>(); private dragStart: string | null = null;
  clipboard: Item[] = [];
  media: (id: string) => MediaInfo | undefined = () => undefined;
  constructor(project: Project) { this.s = { project, selected: [], playhead: 0, playing: false, zoom: 60, snap: true, dirty: 0 }; }
  subscribe = (f: Listener) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.s;
  private emit() { this.subs.forEach((f) => f()); }
  set(patch: Partial<State>) { this.s = { ...this.s, ...patch }; this.emit(); }

  // ---------------------------------------------------------------- history
  private snap() { return JSON.stringify(this.s.project); }
  edit(f: (p: Project) => void) {
    this.undoStack.push(this.snap()); if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    const p = JSON.parse(this.snap()) as Project; f(p);
    this.s = { ...this.s, project: p, dirty: this.s.dirty + 1 }; this.emit();
  }
  begin() { this.dragStart = this.snap(); }
  live(f: (p: Project) => void) {
    if (!this.dragStart) this.begin();
    const p = JSON.parse(this.snap()) as Project; f(p);
    this.s = { ...this.s, project: p }; this.emit();
  }
  commit() {
    if (!this.dragStart) return;
    if (this.dragStart !== this.snap()) { this.undoStack.push(this.dragStart); this.redoStack = []; this.s = { ...this.s, dirty: this.s.dirty + 1 }; }
    this.dragStart = null; this.emit();
  }
  cancelLive() { if (this.dragStart) { this.s = { ...this.s, project: JSON.parse(this.dragStart) }; this.dragStart = null; this.emit(); } }
  canUndo = () => this.undoStack.length > 0;
  canRedo = () => this.redoStack.length > 0;
  undo() { const prev = this.undoStack.pop(); if (!prev) return; this.redoStack.push(this.snap()); this.s = { ...this.s, project: JSON.parse(prev), dirty: this.s.dirty + 1 }; this.emit(); }
  redo() { const next = this.redoStack.pop(); if (!next) return; this.undoStack.push(this.snap()); this.s = { ...this.s, project: JSON.parse(next), dirty: this.s.dirty + 1 }; this.emit(); }
  /** Replaces the whole project (a restored version or recovered work), as one undo step. */
  replace(p: Project) { this.edit((d) => { Object.assign(d, JSON.parse(JSON.stringify(p))); }); }

  // ---------------------------------------------------------------- finding things
  find(id: string, p = this.s.project): { item: Item; track: Track } | null {
    for (const track of p.tracks) { const item = track.items.find((i) => i.id === id); if (item) return { item, track }; }
    return null;
  }
  selectedItems(): Item[] { return this.s.selected.map((id) => this.find(id)?.item).filter(Boolean) as Item[]; }
  duration = () => projectDuration(this.s.project);
  select(ids: string[]) { this.set({ selected: ids }); }
  seek(t: number) { this.set({ playhead: clamp(t, 0, Math.max(this.duration(), 0)) }); }

  // ---------------------------------------------------------------- placing
  /** The first track of a kind that has room at [start, start+dur), else a new one of that kind. */
  private trackFor(p: Project, kind: TrackKind, start: number, dur: number, prefer?: string): Track {
    const free = (t: Track) => !t.locked && !t.items.some((i) => i.start < start + dur - 1e-3 && end(i) > start + 1e-3);
    const want = p.tracks.find((t) => t.id === prefer && t.kind === kind && free(t));
    if (want) return want;
    const found = p.tracks.find((t) => t.kind === kind && free(t));
    if (found) return found;
    const t: Track = { id: uid(), kind, name: { video: "Video", overlay: "Overlay", text: "Text", sticker: "Stickers", audio: "Music", voice: "Voiceover", effect: "Effects" }[kind], locked: false, hidden: false, muted: false, solo: false, items: [] };
    const idx = p.tracks.findIndex((x) => x.kind === kind);
    p.tracks.splice(idx >= 0 ? idx : p.tracks.length, 0, t);
    return t;
  }
  /** Adds a file to the timeline: videos and pictures to the end of the video track (or overlay at the playhead), sound at the playhead. */
  addMedia(m: MediaInfo, o: { at?: number; kind?: TrackKind; track?: string } = {}) {
    const dur = m.kind === "image" ? 4 : Math.max(0.1, m.duration ?? 5);
    let id = "";
    this.edit((p) => {
      const kind: TrackKind = o.kind ?? (m.kind === "audio" ? (m.source === "voice" || m.source === "tts" ? "voice" : "audio") : "video");
      const main = p.tracks.find((t) => t.kind === "video");
      const start = o.at ?? (kind === "video" && main ? main.items.reduce((x, i) => Math.max(x, end(i)), 0) : this.s.playhead);
      const t = this.trackFor(p, kind, start, dur, o.track);
      const c = newClip(m.id, start, dur, { name: m.name, fx: m.kind === "image" && kind === "video" ? [{ id: "kenBurns", amount: 0.4 }] : [] });
      if (kind === "overlay") c.tf.scale = 0.5;
      t.items.push(c); id = c.id;
    });
    this.select([id]);
    return id;
  }
  addText(text = "Your text", o: Partial<TextItem> = {}) {
    let id = "";
    this.edit((p) => {
      const start = o.start ?? this.s.playhead, dur = o.dur ?? 3;
      const t = this.trackFor(p, "text", start, dur);
      const it = newText(text, start, dur, o.style ?? undefined, o); t.items.push(it); id = it.id;
    });
    this.select([id]); return id;
  }
  addSticker(emoji: string | null, mediaId: string | null) {
    let id = "";
    this.edit((p) => {
      const start = this.s.playhead, dur = 3;
      const t = this.trackFor(p, "sticker", start, dur);
      const it = { type: "sticker" as const, id: uid(), start, dur, emoji: emoji ?? undefined, mediaId: mediaId ?? undefined, anim: { in: "pop" as const, out: "fade" as const, loop: "none" as const, inDur: 0.4, outDur: 0.3 },
        blend: "normal" as const, tf: { x: 0.5, y: 0.4, scale: mediaId ? 0.35 : 1, rotation: 0, opacity: 1, flipH: false, flipV: false }, keys: {} };
      t.items.push(it); id = it.id;
    });
    this.select([id]); return id;
  }
  addEffect(fxId: ClipItem["fx"][number]["id"], amount = 0.6) {
    let id = "";
    this.edit((p) => {
      const start = this.s.playhead, dur = 2;
      const t = this.trackFor(p, "effect", start, dur);
      const it = { type: "effect" as const, id: uid(), start, dur, fx: { id: fxId, amount }, keys: {}, tf: { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1, flipH: false, flipV: false } };
      t.items.push(it); id = it.id;
    });
    this.select([id]); return id;
  }

  // ---------------------------------------------------------------- editing items
  update(id: string, f: (i: Item, t: Track) => void) { this.edit((p) => { const r = this.find(id, p); if (r) f(r.item, r.track); }); }
  liveUpdate(id: string, f: (i: Item, t: Track) => void) { this.live((p) => { const r = this.find(id, p); if (r) f(r.item, r.track); }); }

  /** Splits the selected items (or every item under the playhead on unlocked tracks if none is selected) at the playhead. */
  split(at = this.s.playhead) {
    const ids = this.s.selected.length ? this.s.selected : this.s.project.tracks.filter((t) => !t.locked).flatMap((t) => t.items.filter((i) => i.start < at && end(i) > at).map((i) => i.id));
    if (!ids.length) return;
    const made: string[] = [];
    this.edit((p) => {
      for (const id of ids) {
        const r = this.find(id, p); if (!r || r.track.locked) continue;
        const it = r.item; if (!(it.start + 0.04 < at && end(it) - 0.04 > at)) continue;
        const left = at - it.start;
        const b = JSON.parse(JSON.stringify(it)) as Item; b.id = uid(); b.start = at; b.dur = it.dur - left;
        it.dur = left;
        if (it.type === "clip" && b.type === "clip") {
          if (!it.freeze) {
            if (it.reverse) it.in = it.in + b.dur * it.speed;   // a reversed clip plays its file backwards: the right half is the start of the file
            else b.in = it.in + left * it.speed;
          }
          b.trans = null;
          b.audio.fadeIn = 0; it.audio.fadeOut = 0;
        }
        // keyframes: each side keeps its own, the right side counted from its new start
        for (const k of Object.keys(it.keys) as KeyProp[]) {
          const all = it.keys[k] ?? [];
          it.keys[k] = all.filter((x) => x.t <= left);
          b.keys[k] = all.filter((x) => x.t > left).map((x) => ({ ...x, t: x.t - left }));
        }
        if (it.type === "text" && b.type === "text" && it.words) { it.words = it.words.filter((w) => w.s < at); b.words = b.words?.filter((w) => w.e > at); }
        r.track.items.push(b); made.push(b.id);
      }
    });
    if (made.length) this.select(made);
  }
  remove(ids = this.s.selected, ripple = false) {
    if (!ids.length) return;
    this.edit((p) => {
      for (const id of ids) {
        const r = this.find(id, p); if (!r || r.track.locked) continue;
        const { item, track } = r;
        track.items = track.items.filter((i) => i.id !== id);
        if (ripple) for (const i of track.items) if (i.start >= end(item) - 1e-3) i.start = Math.max(0, i.start - item.dur);
      }
    });
    this.select([]);
  }
  copy() { this.clipboard = JSON.parse(JSON.stringify(this.selectedItems())); }
  cut() { this.copy(); this.remove(); }
  paste() {
    if (!this.clipboard.length) return;
    const first = Math.min(...this.clipboard.map((i) => i.start));
    const ids: string[] = [];
    this.edit((p) => {
      for (const src of this.clipboard) {
        const it = JSON.parse(JSON.stringify(src)) as Item; it.id = uid(); it.start = this.s.playhead + (src.start - first);
        if (it.type === "clip") it.trans = null;
        const kind: TrackKind = it.type === "text" ? "text" : it.type === "sticker" ? "sticker" : it.type === "effect" ? "effect" : this.media(it.mediaId)?.kind === "audio" ? "audio" : "overlay";
        this.trackFor(p, kind, it.start, it.dur).items.push(it); ids.push(it.id);
      }
    });
    this.select(ids);
  }
  duplicate() {
    const ids: string[] = [];
    this.edit((p) => {
      for (const id of this.s.selected) {
        const r = this.find(id, p); if (!r) continue;
        const it = JSON.parse(JSON.stringify(r.item)) as Item; it.id = uid(); it.start = end(r.item);
        if (it.type === "clip") it.trans = null;
        const clash = r.track.items.some((i) => i.start < end(it) - 1e-3 && end(i) > it.start + 1e-3);
        (clash ? this.trackFor(p, r.track.kind, it.start, it.dur) : r.track).items.push(it); ids.push(it.id);
      }
    });
    this.select(ids);
  }
  /** Puts another file in a clip's place, keeping its length, position and look. */
  replaceClip(id: string, m: MediaInfo) {
    this.update(id, (i) => { if (i.type !== "clip") return; i.mediaId = m.id; i.name = m.name; i.in = 0; if (m.duration && !i.loop) i.dur = Math.min(i.dur, m.duration / i.speed); });
  }
  /** A 2-second still of the frame under the playhead, inserted there (the rest of the track moves right). */
  freezeFrame(id: string, len = 2) {
    const at = this.s.playhead;
    const r = this.find(id); if (!r || r.item.type !== "clip" || at <= r.item.start || at >= end(r.item)) return;
    this.split(at);
    const right = this.s.selected[0];
    let made = "";
    this.edit((p) => {
      const t = p.tracks.find((x) => x.id === r.track.id)!;
      const rc = t.items.find((i) => i.id === right) as ClipItem | undefined;
      if (!rc) return;
      for (const i of t.items) if (i.start >= at - 1e-3) i.start += len;
      const f = { ...JSON.parse(JSON.stringify(rc)), id: uid(), start: at, dur: len, freeze: true, trans: null, keys: {} } as ClipItem;
      f.in = rc.reverse ? rc.in + rc.dur * rc.speed : rc.in;
      f.audio = { ...f.audio, volume: 0 };
      t.items.push(f); made = f.id;
    });
    if (made) this.select([made]);
  }
  /** Changes a clip's speed, keeping the same part of its file (its length on the timeline changes). */
  setSpeed(id: string, speed: number) {
    this.update(id, (i) => {
      if (i.type !== "clip") return;
      const span = srcSpan(i) || i.dur;
      i.speed = clamp(speed, 0.1, 10);
      if (!i.freeze) i.dur = Math.max(0.05, span / i.speed);
    });
  }
  setKey(id: string, prop: KeyProp, value: number, on = true) {
    this.update(id, (i) => {
      const local = clamp(this.s.playhead - i.start, 0, i.dur);
      const list = (i.keys[prop] ?? []).filter((k) => Math.abs(k.t - local) > 0.02);
      if (on) list.push({ t: local, v: value, e: "inOut" });
      i.keys[prop] = list.sort((a, b) => a.t - b.t);
      if (!i.keys[prop]!.length) delete i.keys[prop];
    });
  }

  // ---------------------------------------------------------------- tracks and markers
  addTrack(kind: TrackKind) { this.edit((p) => { const t: Track = { id: uid(), kind, name: `${kind[0].toUpperCase()}${kind.slice(1)}`, locked: false, hidden: false, muted: false, solo: false, items: [] }; const idx = p.tracks.findIndex((x) => x.kind === kind); p.tracks.splice(idx >= 0 ? idx : p.tracks.length, 0, t); }); }
  removeTrack(id: string) { this.edit((p) => { p.tracks = p.tracks.filter((t) => t.id !== id); }); }
  trackFlag(id: string, flag: "locked" | "hidden" | "muted" | "solo") { this.edit((p) => { const t = p.tracks.find((x) => x.id === id); if (t) t[flag] = !t[flag]; }); }
  addMarker(label = "", t = this.s.playhead) { this.edit((p) => { p.markers.push({ id: uid(), t, label, color: label === "beat" ? "#facc15" : "#f472b6" }); }); }
  /** Moves an item to another time and, if it fits there, another track. */
  moveTo(p: Project, id: string, start: number, trackId?: string) {
    const r = this.find(id, p); if (!r) return;
    r.item.start = Math.max(0, start);
    if (trackId && trackId !== r.track.id) {
      const to = p.tracks.find((t) => t.id === trackId);
      const media = r.item.type === "clip" ? this.media(r.item.mediaId) : undefined;
      if (to && !to.locked && fits(to.kind, r.item, media)) { r.track.items = r.track.items.filter((i) => i.id !== id); to.items.push(r.item); if (r.item.type === "clip") r.item.trans = null; }
    }
  }

  // ---------------------------------------------------------------- captions
  /** Turns timed words into caption items on a Captions track (lines of up to 6 words or 2.8 seconds). */
  addCaptions(words: Word[], karaoke = true) {
    if (!words.length) return 0;
    const lines: Word[][] = []; let cur: Word[] = [];
    for (const w of words) {
      if (cur.length && (cur.length >= 6 || w.e - cur[0].s > 2.8 || w.s - cur[cur.length - 1].e > 0.8 || /[.!?]$/.test(cur[cur.length - 1].w))) { lines.push(cur); cur = []; }
      cur.push(w);
    }
    if (cur.length) lines.push(cur);
    this.edit((p) => {
      let t = p.tracks.find((x) => x.kind === "text" && x.name === "Captions");
      if (!t) { t = { id: uid(), kind: "text", name: "Captions", locked: false, hidden: false, muted: false, solo: false, items: [] }; p.tracks.splice(Math.max(0, p.tracks.findIndex((x) => x.kind === "text")), 0, t); }
      const st = p.captionStyle;
      lines.forEach((l, i) => {
        const start = l[0].s, next = lines[i + 1]?.[0].s ?? Infinity;
        const stop = Math.min(Math.max(l[l.length - 1].e, start + 0.4), next);
        t!.items = t!.items.filter((x) => !(x.start < stop && end(x) > start));
        t!.items.push(newText(l.map((w) => w.w).join(" "), start, stop - start, JSON.parse(JSON.stringify(st)), { words: l, karaoke, tf: { x: 0.5, y: 0.78, scale: 1, rotation: 0, opacity: 1, flipH: false, flipV: false } }));
      });
    });
    return lines.length;
  }
  /** Joins two caption items into one. */
  mergeCaptions(a: string, b: string) {
    this.edit((p) => {
      const ra = this.find(a, p), rb = this.find(b, p);
      if (!ra || !rb || ra.item.type !== "text" || rb.item.type !== "text") return;
      const [x, y] = ra.item.start <= rb.item.start ? [ra.item, rb.item] : [rb.item, ra.item];
      x.text = `${x.text} ${y.text}`; x.words = [...(x.words ?? []), ...(y.words ?? [])]; x.dur = end(y) - x.start;
      rb.track.items = rb.track.items.filter((i) => i.id !== y.id);
    });
  }
  /** Applies a caption style to every caption item. */
  styleCaptions(st: TextItem["style"]) {
    this.edit((p) => { p.captionStyle = JSON.parse(JSON.stringify(st)); for (const t of p.tracks) for (const i of t.items) if (i.type === "text" && i.words) i.style = JSON.parse(JSON.stringify(st)); });
  }
}

export function useEditor<T>(e: Editor, pick: (s: State) => T): T {
  return useSyncExternalStore(e.subscribe, () => pick(e.get()));
}
