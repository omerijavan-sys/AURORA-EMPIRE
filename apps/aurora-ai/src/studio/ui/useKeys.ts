/**
 * Keyboard shortcuts: Space play/pause, Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo, Ctrl+S save, Delete removes the
 * selected clip, Ctrl+C / Ctrl+V / Ctrl+D copy, paste and duplicate it, Ctrl+E splits it at the playhead, Home goes to the start,
 * R records. None of them fire while typing in a box.
 */
import { useEffect } from "react";
import { toast } from "sonner";
import type { Ed } from "./context";
import { deleteClip, duplicateClip, pasteClip, placeAt, splitAt } from "../actions";

export function useKeys(ed: Ed) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const { store, engine, sel } = ed;
      const t = engine.transport;
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); void ed.flushSave().then((ok) => ok && toast.success("Saved")); return; }
      if (typing) return;
      if (e.code === "Space") { e.preventDefault(); engine.unlock(); if (t.playing) t.pause(); else void t.play(); return; }
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); store.redo(); return; }
      if (e.key === "Home") { e.preventDefault(); t.seek(0); return; }
      if (!mod && e.key.toLowerCase() === "r" && !e.repeat) { e.preventDefault(); ed.toggleRecord(); return; }
      const clip = sel.clip ? store.state.doc.clips.find((c) => c.id === sel.clip) : null;
      if ((e.key === "Delete" || e.key === "Backspace") && clip) { e.preventDefault(); deleteClip(store, clip.id); ed.select(sel.track, null); return; }
      if (mod && e.key.toLowerCase() === "c" && clip) { e.preventDefault(); ed.clipboard.current = clip; toast("Clip copied"); return; }
      if (mod && e.key.toLowerCase() === "v" && ed.clipboard.current) {
        e.preventDefault();
        const track = sel.track && store.state.doc.tracks.some((x) => x.id === sel.track) ? sel.track : ed.clipboard.current.track;
        if (!store.state.doc.tracks.some((x) => x.id === track)) return;
        const id = pasteClip(store, ed.clipboard.current, placeAt(store.state.doc, t.position()), track);
        ed.select(track, id); return;
      }
      if (mod && e.key.toLowerCase() === "d" && clip) { e.preventDefault(); const id = duplicateClip(store, clip.id); if (id) ed.select(clip.track, id); return; }
      if (mod && e.key.toLowerCase() === "e" && clip) { e.preventDefault(); const id = splitAt(store, clip.id, t.position()); if (!id) toast("Move the playhead inside the clip to split it."); return; }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [ed]);
}
