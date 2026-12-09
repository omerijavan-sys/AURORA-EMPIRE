import { useEffect, useState } from "preact/hooks";
import { createPost } from "../lib/api";
import { shrinkPhoto, uploadMedia } from "../lib/media";
import { myId } from "../lib/session";
import { go } from "../lib/router";
import { toast, errorText } from "../lib/ui";
import { feedStale } from "./Feed";

const MAX_VIDEO = 40 * 1024 * 1024; // Elite doesn't re-encode videos (too heavy for low-end phones), so it keeps them short

export default function Create() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (e: Event) => {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!/^(image|video)\//.test(f.type)) return toast("Choose a photo or a video");
    if (f.type.startsWith("video/") && f.size > MAX_VIDEO) return toast("That video is over 40 MB. Choose a shorter one.");
    if (preview) URL.revokeObjectURL(preview);
    setFile(f); setPreview(URL.createObjectURL(f));
  };

  const share = async () => {
    const me = myId();
    if (!me) return go("signin");
    if (!file && !caption.trim()) return toast("Add a photo, a video or some words");
    try {
      let url: string | null = null;
      let type: "image" | "video" | "text" = "text";
      if (file) {
        type = file.type.startsWith("video/") ? "video" : "image";
        let f = file;
        if (type === "image") { setBusy("Making the photo smaller…"); f = await shrinkPhoto(file); }
        setBusy(`Uploading ${(f.size / 1048576).toFixed(1)} MB…`);
        url = await uploadMedia(me, f);
      }
      setBusy("Sharing…");
      await createPost(me, caption.trim().slice(0, 2200), url, type);
      toast("Posted");
      setFile(null); setCaption("");
      feedStale();
      go("feed");
    } catch (e) { toast(errorText(e)); }
    finally { setBusy(""); }
  };

  if (!myId()) return <section class="screen"><p class="muted">Sign in to post.</p><button class="btn" onClick={() => go("signin")}>Sign in</button></section>;

  return (
    <section class="screen create">
      <h1 class="title">New post</h1>
      {preview && file ? (
        <div class="preview">
          {file.type.startsWith("video/") ? <video src={preview} controls playsInline preload="metadata" /> : <img src={preview} alt="" />}
          <button class="link danger" onClick={() => { setFile(null); setPreview(null); }} disabled={!!busy}>Remove</button>
        </div>
      ) : (
        <label class="picker">
          <input type="file" accept="image/*,video/*" onChange={pick} hidden />
          <span>Choose a photo or video</span>
          <small class="muted">Photos are made smaller before upload to save data.</small>
        </label>
      )}
      <textarea value={caption} onInput={e => setCaption(e.currentTarget.value)} placeholder="Write a caption…" maxLength={2200} rows={4} />
      <button class="btn wide" onClick={share} disabled={!!busy}>{busy || "Share"}</button>
    </section>
  );
}
